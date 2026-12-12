/**
 * EconoLens inbox automation — configuration from environment variables.
 * All secrets live in Vercel → Project → Settings → Environment Variables.
 * Nothing here is hard-coded except Hostinger's published server names.
 */

export interface InboxConfig {
  address: string
  password: string
  imapHost: string
  imapPort: number
  smtpHost: string
  smtpPort: number
  /** Master switch for sending replies. Anything other than "true" = log only. */
  autoReplyEnabled: boolean
  /** Where the per-run summary goes (KP). Optional. */
  notifyEmail?: string
  /** Emails older than this are logged but never auto-replied (first-run backlog). */
  replyMaxAgeHours: number
  /** Only look at mail received in the last N days. */
  lookbackDays: number
  /** Cap per run, so one run stays inside the function time limit. */
  maxPerRun: number
  maxAttachmentBytes: number
  siteUrl: string
  anthropicKey?: string
}

export function loadInboxConfig(): { config?: InboxConfig; missing: string[] } {
  const address = process.env.INBOX_EMAIL_ADDRESS || 'info@econolens.co.in'
  const password = process.env.INBOX_EMAIL_PASSWORD || ''
  const missing: string[] = []
  if (!password) missing.push('INBOX_EMAIL_PASSWORD')
  if (!process.env.SANITY_API_TOKEN) missing.push('SANITY_API_TOKEN')
  if (missing.length) return { missing }

  return {
    missing,
    config: {
      address,
      password,
      imapHost: process.env.INBOX_IMAP_HOST || 'imap.hostinger.com',
      imapPort: Number(process.env.INBOX_IMAP_PORT || 993),
      smtpHost: process.env.INBOX_SMTP_HOST || 'smtp.hostinger.com',
      smtpPort: Number(process.env.INBOX_SMTP_PORT || 465),
      autoReplyEnabled: process.env.INBOX_AUTOREPLY_ENABLED === 'true',
      notifyEmail: process.env.INBOX_NOTIFY_EMAIL || undefined,
      replyMaxAgeHours: Number(process.env.INBOX_REPLY_MAX_AGE_HOURS || 48),
      lookbackDays: Number(process.env.INBOX_LOOKBACK_DAYS || 7),
      maxPerRun: Number(process.env.INBOX_MAX_PER_RUN || 4),
      maxAttachmentBytes: Number(process.env.INBOX_MAX_ATTACHMENT_MB || 10) * 1024 * 1024,
      siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.econolens.co.in').replace(/\/$/, '').replace('://econolens', '://www.econolens'),
      anthropicKey: process.env.ANTHROPIC_API_KEY || undefined,
    },
  }
}

/** IMAP keyword set on every processed message (leaves Read/Unread untouched for KP). */
export const PROCESSED_KEYWORD = '$EconoLensDone'

export const CLASSIFIER_MODEL = 'claude-haiku-4-5-20251001'
export const PRECHECK_MODEL = 'claude-sonnet-4-6'
