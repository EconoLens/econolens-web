/**
 * EconoLens inbox automation — pure helper functions (no network).
 * Kept separate so they can be unit-tested without a mailbox.
 */

import { createHash } from 'node:crypto'

export type HeaderLookup = (name: string) => string | undefined

const AUTOMATED_SENDER = /(^|[._+-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce[s]?|notifications?|alerts?)([._+@-]|$)/i

/**
 * True when an email is itself automatic (bounce, out-of-office, list mail,
 * system notification). We never auto-reply to these: replying to an
 * auto-reply is how two robots end up emailing each other forever.
 */
export function isAutomatedEmail(fromEmail: string, header: HeaderLookup, ownAddress: string): boolean {
  const from = (fromEmail || '').toLowerCase().trim()
  if (!from) return true
  if (from === ownAddress.toLowerCase()) return true
  if (AUTOMATED_SENDER.test(from.split('@')[0] + '@')) return true

  const autoSubmitted = (header('auto-submitted') || '').toLowerCase()
  if (autoSubmitted && autoSubmitted !== 'no') return true

  const precedence = (header('precedence') || '').toLowerCase()
  if (['bulk', 'list', 'junk', 'auto_reply'].includes(precedence)) return true

  if (header('list-id') || header('list-unsubscribe')) return true
  if (header('x-autoreply') || header('x-autorespond') || header('x-auto-response-suppress')) return true

  const ctype = (header('content-type') || '').toLowerCase()
  if (ctype.includes('multipart/report')) return true // delivery status / bounce

  return false
}

/** Stable Sanity document id for an email, from its Message-ID (or a fallback). */
export function inboxDocId(messageId: string | undefined, fallback: string): string {
  const key = (messageId || '').trim() || fallback
  return 'inbox-' + createHash('sha1').update(key).digest('hex').slice(0, 24)
}

export function submissionDocId(inboxId: string): string {
  return inboxId.replace(/^inbox-/, 'submission-')
}

/** Short human reference shown to authors, e.g. "EL-RB-3F9A2C". */
export function submissionReference(inboxId: string): string {
  return 'EL-RB-' + inboxId.replace(/^inbox-/, '').slice(0, 6).toUpperCase()
}

/**
 * The exact declaration line authors are asked to paste into their email.
 * Detection is deliberately strict: if the line is not there, the editor
 * confirms by reply instead of the system assuming consent.
 */
export const DECLARATION_LINE =
  'I declare that this work is my own, that I have the right to publish it, that publishing it on EconoLens does not conflict with any university or journal policy, and that I grant EconoLens a non-exclusive licence to publish it.'

export function hasDeclaration(text: string): boolean {
  const t = (text || '').toLowerCase().replace(/\s+/g, ' ')
  return (
    t.includes('this work is my own') &&
    t.includes('right to publish') &&
    /non-exclusive licen[cs]e/.test(t)
  )
}

export function countWords(text: string): number {
  const m = (text || '').trim().match(/\S+/g)
  return m ? m.length : 0
}

export const ACCEPTED_ATTACHMENT_TYPES: Record<string, 'pdf' | 'docx'> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
}

export function attachmentKind(contentType: string | undefined, filename: string | undefined): 'pdf' | 'docx' | null {
  const byType = ACCEPTED_ATTACHMENT_TYPES[(contentType || '').toLowerCase()]
  if (byType) return byType
  const name = (filename || '').toLowerCase()
  if (name.endsWith('.pdf')) return 'pdf'
  if (name.endsWith('.docx')) return 'docx'
  return null
}

/** Trim quoted reply history and cap length before storing or classifying. */
export function cleanBody(text: string, max = 8000): string {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (const line of lines) {
    if (/^On .+wrote:\s*$/.test(line.trim())) break
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(line.trim())) break
    if (line.trim().startsWith('>')) continue
    out.push(line)
  }
  const joined = out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return joined.length > max ? joined.slice(0, max) + '\n…[trimmed]' : joined
}

/** "Re: " prefix without stacking "Re: Re: Re:". */
export function replySubject(subject: string | undefined): string {
  const s = (subject || '').trim() || 'Your message to EconoLens'
  return /^re:/i.test(s) ? s : `Re: ${s}`
}

/** Parse a JSON object out of a model reply that may be wrapped in prose or fences. */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const v = JSON.parse(text.slice(start, end + 1))
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export function asString(v: unknown, max = 300): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  return s ? s.slice(0, max) : undefined
}

export function asStringArray(v: unknown, maxItems = 8, maxLen = 300): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x) => typeof x === 'string' && x.trim()).slice(0, maxItems).map((x: string) => x.trim().slice(0, maxLen))
}

export function asHttpUrl(v: unknown): string | undefined {
  const s = asString(v, 500)
  if (!s) return undefined
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}
