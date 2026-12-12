/**
 * EconoLens inbox automation — one run over info@econolens.co.in.
 *
 *   IMAP (Hostinger) → parse → classify → [submission: store file, pre-check]
 *   → fixed-template auto-reply over SMTP (+ copy in Sent) → log in Sanity
 *   → mark the message with an IMAP keyword → summary email to KP.
 *
 * Safety rails:
 *   • INBOX_AUTOREPLY_ENABLED must be "true" or nothing is sent to senders.
 *   • Never replies to auto-replies, bounces, list mail, spam, or ourselves.
 *   • Never replies to mail older than INBOX_REPLY_MAX_AGE_HOURS (backlog).
 *   • At most 2 automatic replies per sender per 24 hours.
 *   • Each email is processed once (Sanity id derived from Message-ID).
 *   • Read/Unread state in the mailbox is left alone for KP.
 *   • Nothing is ever published — submissions wait in Studio for KP.
 */

import { ImapFlow } from 'imapflow'
import { simpleParser, type ParsedMail, type Attachment } from 'mailparser'
import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'
import { randomUUID } from 'node:crypto'
import { sanityWriteClient } from '@/lib/sanity'
import { PROCESSED_KEYWORD, type InboxConfig } from './config'
import { classifyEmail, type InboxCategory } from './classify'
import { extractText, precheckManuscript, type Precheck } from './manuscript'
import { renderReply, type TemplateId } from './templates'
import {
  attachmentKind,
  cleanBody,
  hasDeclaration,
  inboxDocId,
  isAutomatedEmail,
  replySubject,
  submissionDocId,
  submissionReference,
} from './guards'

export interface RunEntry {
  from: string
  subject: string
  category: InboxCategory
  template?: TemplateId
  replySent: boolean
  skippedReason?: string
  submissionId?: string
  reference?: string
  precheck?: Precheck['verdict']
  followUp?: boolean
  error?: string
}

export interface RunReport {
  ok: boolean
  dryRun: boolean
  autoReplyEnabled: boolean
  scanned: number
  processed: RunEntry[]
  skippedAlreadyDone: number
  stoppedEarly: boolean
  keywordSupported: boolean
  error?: string
}

const TIME_BUDGET_MS = 45_000
const MAX_MANUSCRIPTS = 3

function headerLookup(mail: ParsedMail) {
  return (name: string): string | undefined => {
    const v = mail.headers.get(name.toLowerCase()) as unknown
    if (v == null) return undefined
    if (typeof v === 'string') return v
    if (typeof v === 'object' && v && 'value' in (v as Record<string, unknown>)) return String((v as { value: unknown }).value)
    return String(v)
  }
}

function asList(v: string | string[] | undefined): string[] {
  if (!v) return []
  return Array.isArray(v) ? v : [v]
}

export async function processInbox(cfg: InboxConfig, opts: { dryRun?: boolean } = {}): Promise<RunReport> {
  const started = Date.now()
  const dryRun = !!opts.dryRun
  const report: RunReport = {
    ok: true,
    dryRun,
    autoReplyEnabled: cfg.autoReplyEnabled,
    scanned: 0,
    processed: [],
    skippedAlreadyDone: 0,
    stoppedEarly: false,
    keywordSupported: true,
  }

  const imap = new ImapFlow({
    host: cfg.imapHost,
    port: cfg.imapPort,
    secure: true,
    auth: { user: cfg.address, pass: cfg.password },
    logger: false,
  })
  const smtp = nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpPort === 465,
    auth: { user: cfg.address, pass: cfg.password },
  })

  await imap.connect()
  let sentPath: string | undefined
  try {
    const boxes = await imap.list()
    sentPath = boxes.find((b) => b.specialUse === '\\Sent')?.path ?? boxes.find((b) => /(^|[./])sent$/i.test(b.path))?.path
  } catch {
    /* Sent copy is a nicety, not required */
  }

  const lock = await imap.getMailboxLock('INBOX')
  try {
    const mailbox = imap.mailbox
    const permanent = mailbox && typeof mailbox === 'object' ? mailbox.permanentFlags : undefined
    report.keywordSupported = !!permanent && permanent.has('\\*')

    const since = new Date(Date.now() - cfg.lookbackDays * 24 * 3600 * 1000)
    const query = report.keywordSupported ? { since, unKeyword: PROCESSED_KEYWORD } : { since }
    const found = await imap.search(query, { uid: true })
    const uids = (found || []).sort((a, b) => a - b)
    report.scanned = uids.length

    for (const uid of uids) {
      if (report.processed.length >= cfg.maxPerRun || Date.now() - started > TIME_BUDGET_MS) {
        report.stoppedEarly = report.processed.length < uids.length
        break
      }
      const msg = await imap.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true })
      if (!msg || !msg.source) continue
      const mail = await simpleParser(msg.source)
      const id = inboxDocId(mail.messageId, `${uid}-${msg.internalDate?.toString() ?? ''}`)

      const existing = await sanityWriteClient.getDocument(id)
      if (existing) {
        report.skippedAlreadyDone++
        if (report.keywordSupported && !dryRun) await imap.messageFlagsAdd(String(uid), [PROCESSED_KEYWORD], { uid: true })
        continue
      }

      try {
        const entry = await handleEmail(mail, id, msg.internalDate ? new Date(msg.internalDate) : new Date(), cfg, smtp, imap, sentPath, dryRun)
        report.processed.push(entry)
        if (report.keywordSupported && !dryRun) await imap.messageFlagsAdd(String(uid), [PROCESSED_KEYWORD], { uid: true })
      } catch (err) {
        console.error('[inbox] failed on uid', uid, err)
        report.processed.push({
          from: mail.from?.value[0]?.address ?? '?',
          subject: mail.subject ?? '',
          category: 'enquiry',
          replySent: false,
          error: (err as Error).message.slice(0, 300),
        })
        // Not marked done: it will be retried next run.
      }
    }
  } catch (err) {
    report.ok = false
    report.error = (err as Error).message
  } finally {
    lock.release()
  }

  if (!dryRun && cfg.notifyEmail && report.processed.length) {
    try {
      await smtp.sendMail({
        from: `EconoLens Inbox Bot <${cfg.address}>`,
        to: cfg.notifyEmail,
        subject: `[EconoLens inbox] ${report.processed.length} new email(s) processed`,
        text: summaryText(report, cfg),
        headers: { 'Auto-Submitted': 'auto-generated' },
      })
    } catch (err) {
      console.error('[inbox] summary email failed:', (err as Error).message)
    }
  }

  await imap.logout().catch(() => undefined)
  return report
}

async function handleEmail(
  mail: ParsedMail,
  id: string,
  internalDate: Date,
  cfg: InboxConfig,
  smtp: nodemailer.Transporter,
  imap: ImapFlow,
  sentPath: string | undefined,
  dryRun: boolean,
): Promise<RunEntry> {
  const sender = mail.from?.value[0]
  const fromEmail = (sender?.address || '').toLowerCase()
  const fromName = sender?.name || undefined
  const subject = (mail.subject || '').slice(0, 300)
  const body = cleanBody(mail.text || '')
  const receivedAt = mail.date ?? internalDate
  const ageHours = (Date.now() - receivedAt.getTime()) / 3_600_000

  const files: Attachment[] = (mail.attachments || []).filter((a) => a.contentDisposition !== 'inline' || a.filename)
  const manuscripts = files
    .map((a) => ({ a, kind: attachmentKind(a.contentType, a.filename) }))
    .filter((x): x is { a: Attachment; kind: 'pdf' | 'docx' } => !!x.kind && x.a.size <= cfg.maxAttachmentBytes)
    .slice(0, MAX_MANUSCRIPTS)

  const entry: RunEntry = { from: fromEmail, subject, category: 'enquiry', replySent: false }
  let template: TemplateId | undefined
  let reason = ''
  let submissionRef: string | undefined
  let submissionIdForLink: string | undefined

  // ── 1. Is this a follow-up to an existing submission? ────────────────────
  const refMatch = `${subject}\n${body}`.match(/EL-RB-([0-9A-F]{6})/i)
  const followUpOf = refMatch
    ? await sanityWriteClient.fetch<{ _id: string; reference: string; declarationConfirmed?: boolean; manuscripts?: unknown[]; emailNote?: string } | null>(
        `*[_type == "researchSubmission" && reference == $ref && authorEmail == $email][0]{_id, reference, declarationConfirmed, manuscripts, emailNote}`,
        { ref: `EL-RB-${refMatch[1].toUpperCase()}`, email: fromEmail },
      )
    : null

  if (followUpOf) {
    entry.category = 'submission'
    entry.followUp = true
    reason = `follow-up to ${followUpOf.reference}`
    submissionRef = followUpOf.reference
    submissionIdForLink = followUpOf._id
    const declarationNow = hasDeclaration(body)
    const wasConfirmed = !!followUpOf.declarationConfirmed
    const prevFileCount = followUpOf.manuscripts?.length ?? 0
    const newFiles = dryRun ? [] : await uploadManuscripts(manuscripts)
    const patch = sanityWriteClient.patch(followUpOf._id).set({
      emailNote: `${followUpOf.emailNote ?? ''}\n\n--- Follow-up ${receivedAt.toISOString()} ---\n${body}`.slice(-8000),
    })
    if (declarationNow) patch.set({ declarationConfirmed: true })
    if (newFiles.length) patch.setIfMissing({ manuscripts: [] }).append('manuscripts', newFiles)
    if (newFiles.length) {
      const pc = await runPrecheck(manuscripts[0], cfg)
      patch.set(precheckFields(pc))
      entry.precheck = pc.verdict
    }
    if (!dryRun) await patch.commit()

    const hasFileNow = prevFileCount + newFiles.length > 0
    if (declarationNow && !wasConfirmed && hasFileNow) template = 'submission_received'
    else if (newFiles.length && !(wasConfirmed || declarationNow)) template = 'submission_received_need_declaration'
    // otherwise: a note from the author — logged for KP, no automatic reply
  } else {
    // ── 2. Classify ─────────────────────────────────────────────────────────
    const automated = isAutomatedEmail(fromEmail, headerLookup(mail), cfg.address)
    const cls = automated
      ? { category: 'automated' as const, reason: 'automatic/bulk email headers', details: {} as Record<string, string | undefined> }
      : await classifyEmail(
          { fromName, fromEmail, subject, body, attachmentNames: files.map((f) => f.filename || '(file)'), hasManuscript: manuscripts.length > 0 },
          cfg.anthropicKey,
        )
    entry.category = cls.category
    reason = cls.reason

    if (cls.category === 'submission') {
      const subId = submissionDocId(id)
      submissionRef = submissionReference(id)
      submissionIdForLink = subId
      const declaration = hasDeclaration(body)
      const uploaded = dryRun ? [] : await uploadManuscripts(manuscripts)
      const pc = manuscripts.length ? await runPrecheck(manuscripts[0], cfg) : undefined
      entry.precheck = pc?.verdict
      const d = cls.details as Record<string, string | undefined>
      if (!dryRun) {
        await sanityWriteClient.createIfNotExists({
          _id: subId,
          _type: 'researchSubmission',
          reference: submissionRef,
          authorName: d.authorName || fromName,
          authorEmail: fromEmail,
          institution: d.institution,
          country: d.country,
          degreeStatus: d.degreeStatus,
          briefTitle: d.briefTitle || subject,
          thesisTitle: d.thesisTitle,
          thesisUrl: d.thesisUrl,
          emailNote: body,
          manuscripts: uploaded,
          declarationConfirmed: declaration,
          status: pc ? 'prechecked' : 'received',
          receivedAt: receivedAt.toISOString(),
          ...(pc ? precheckFields(pc) : {}),
        })
      }
      template = !manuscripts.length
        ? 'submission_missing_file'
        : declaration
          ? 'submission_received'
          : 'submission_received_need_declaration'
    } else if (cls.category === 'partnership') template = 'partnership'
    else if (cls.category === 'feedback') template = 'feedback'
    else if (cls.category === 'enquiry') template = 'enquiry'
  }

  entry.reference = submissionRef
  entry.submissionId = submissionIdForLink
  entry.template = template

  // ── 3. Decide whether to reply ────────────────────────────────────────────
  let skippedReason: string | undefined
  if (!template) skippedReason = entry.category === 'spam' || entry.category === 'automated' ? `no reply to ${entry.category}` : 'no template needed'
  else if (dryRun) skippedReason = 'dry run'
  else if (!cfg.autoReplyEnabled) skippedReason = 'auto-reply switched off (INBOX_AUTOREPLY_ENABLED)'
  else if (!fromEmail) skippedReason = 'no sender address'
  else if (ageHours > cfg.replyMaxAgeHours) skippedReason = `older than ${cfg.replyMaxAgeHours}h`
  else {
    const recent = await sanityWriteClient.fetch<number>(
      `count(*[_type == "inboundEmail" && fromEmail == $e && autoReply.sent == true && receivedAt > $since])`,
      { e: fromEmail, since: new Date(Date.now() - 24 * 3600 * 1000).toISOString() },
    )
    if (recent >= 2) skippedReason = 'already replied twice to this sender in 24h'
  }

  let sentAt: string | undefined
  if (template && !skippedReason) {
    const reply = renderReply(template, { name: fromName, reference: submissionRef })
    const message = {
      from: `EconoLens <${cfg.address}>`,
      to: fromEmail,
      subject: replySubject(subject) + (submissionRef && !subject.includes(submissionRef) ? ` [${submissionRef}]` : ''),
      text: reply.text,
      html: reply.html,
      inReplyTo: mail.messageId,
      references: [...asList(mail.references), ...(mail.messageId ? [mail.messageId] : [])],
      headers: { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All' },
    }
    await smtp.sendMail(message)
    sentAt = new Date().toISOString()
    entry.replySent = true
    if (sentPath) {
      try {
        const raw: Buffer = await new MailComposer(message).compile().build()
        await imap.append(sentPath, raw, ['\\Seen'])
      } catch (err) {
        console.error('[inbox] could not copy reply to Sent:', (err as Error).message)
      }
    }
  }
  entry.skippedReason = skippedReason

  // ── 4. Log ───────────────────────────────────────────────────────────────
  if (!dryRun) {
    await sanityWriteClient.createIfNotExists({
      _id: id,
      _type: 'inboundEmail',
      messageId: mail.messageId,
      fromName,
      fromEmail,
      subject,
      receivedAt: receivedAt.toISOString(),
      bodyText: body,
      attachments: files.map((f) => ({
        _key: randomUUID().slice(0, 12),
        filename: f.filename,
        contentType: f.contentType,
        size: f.size,
        stored: entry.category === 'submission' && manuscripts.some((m) => m.a === f),
      })),
      category: entry.category,
      classifierReason: reason.slice(0, 200),
      autoReply: { sent: entry.replySent, template, skippedReason, sentAt },
      handled: entry.category === 'automated' || entry.category === 'spam',
      ...(submissionIdForLink ? { submission: { _type: 'reference', _ref: submissionIdForLink, _weak: true } } : {}),
    })
  }
  return entry
}

async function uploadManuscripts(list: { a: Attachment; kind: 'pdf' | 'docx' }[]) {
  const out: { _type: 'file'; _key: string; asset: { _type: 'reference'; _ref: string } }[] = []
  for (const { a } of list) {
    const asset = await sanityWriteClient.assets.upload('file', a.content, {
      filename: a.filename || 'manuscript',
      contentType: a.contentType,
    })
    out.push({ _type: 'file', _key: randomUUID().slice(0, 12), asset: { _type: 'reference', _ref: asset._id } })
  }
  return out
}

async function runPrecheck(file: { a: Attachment; kind: 'pdf' | 'docx' }, cfg: InboxConfig): Promise<Precheck> {
  try {
    const text = await extractText(file.kind, file.a.content)
    return await precheckManuscript(text, cfg.anthropicKey)
  } catch (err) {
    return { verdict: 'unreadable', strengths: [], issues: [`File could not be read: ${(err as Error).message.slice(0, 120)}`], wordCount: 0 }
  }
}

function precheckFields(pc: Precheck) {
  return {
    wordCount: pc.wordCount,
    precheck: {
      verdict: pc.verdict,
      score: pc.score,
      summary: pc.summary,
      strengths: pc.strengths,
      issues: pc.issues,
      checkedAt: new Date().toISOString(),
    },
  }
}

function summaryText(r: RunReport, cfg: InboxConfig): string {
  const studio = `${cfg.siteUrl}/studio/structure`
  const lines = r.processed.map((e, i) => {
    const bits = [
      `${i + 1}. [${e.category}${e.followUp ? ' · follow-up' : ''}] ${e.subject || '(no subject)'}`,
      `   from: ${e.from}`,
      e.reference ? `   ref: ${e.reference}${e.precheck ? ` · pre-check: ${e.precheck}` : ''}` : '',
      e.replySent ? `   auto-reply sent (${e.template})` : `   no auto-reply${e.skippedReason ? ` — ${e.skippedReason}` : ''}`,
      e.submissionId ? `   open: ${studio}/researchSubmission;${e.submissionId}` : '',
      e.error ? `   ERROR: ${e.error}` : '',
    ]
    return bits.filter(Boolean).join('\n')
  })
  return [
    `Inbox run finished. Auto-reply is ${cfg.autoReplyEnabled ? 'ON' : 'OFF (log only)'}.`,
    '',
    ...lines,
    '',
    r.stoppedEarly ? 'More emails are waiting; they will be picked up in the next run.' : '',
    `All emails: ${studio}/inboundEmail`,
  ].join('\n')
}
