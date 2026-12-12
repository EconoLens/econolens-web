/**
 * EconoLens — Inbound Email log
 *
 * One document per email read from info@econolens.co.in by the inbox
 * automation (src/lib/inbox, /api/cron/inbox). Written by the server only;
 * KP reads it in Studio to see what came in, how it was classified and
 * whether an automatic reply went out.
 *
 * Document _id is derived from the email's Message-ID, so the same email is
 * never processed twice even if the mailbox flag is lost.
 */

import { defineField, defineType } from 'sanity'

export const INBOX_CATEGORIES = [
  { title: '📄 Research Brief submission', value: 'submission' },
  { title: '🤝 Partnership / advertising', value: 'partnership' },
  { title: '❓ General enquiry', value: 'enquiry' },
  { title: '🛠 Correction / feedback on content', value: 'feedback' },
  { title: '🔁 Auto-reply / bounce / newsletter', value: 'automated' },
  { title: '🚫 Spam', value: 'spam' },
]

export default defineType({
  name: 'inboundEmail',
  title: 'Inbox (info@)',
  type: 'document',
  fields: [
    defineField({ name: 'messageId', title: 'Message-ID', type: 'string', readOnly: true }),
    defineField({ name: 'fromName', title: 'From (name)', type: 'string', readOnly: true }),
    defineField({ name: 'fromEmail', title: 'From (email)', type: 'string', readOnly: true }),
    defineField({ name: 'subject', title: 'Subject', type: 'string', readOnly: true }),
    defineField({ name: 'receivedAt', title: 'Received At', type: 'datetime', readOnly: true }),
    defineField({ name: 'bodyText', title: 'Body (plain text, trimmed)', type: 'text', rows: 10, readOnly: true }),
    defineField({
      name: 'attachments',
      title: 'Attachments',
      type: 'array',
      readOnly: true,
      of: [
        {
          type: 'object',
          fields: [
            defineField({ name: 'filename', type: 'string', title: 'File name' }),
            defineField({ name: 'contentType', type: 'string', title: 'Type' }),
            defineField({ name: 'size', type: 'number', title: 'Size (bytes)' }),
            defineField({ name: 'stored', type: 'boolean', title: 'Stored in CMS?' }),
          ],
        },
      ],
    }),
    defineField({
      name: 'category',
      title: 'Category',
      type: 'string',
      options: { list: INBOX_CATEGORIES },
      description: 'Set automatically. You can correct it here.',
    }),
    defineField({ name: 'classifierReason', title: 'Why this category', type: 'string', readOnly: true }),
    defineField({
      name: 'autoReply',
      title: 'Automatic reply',
      type: 'object',
      readOnly: true,
      fields: [
        defineField({ name: 'sent', type: 'boolean', title: 'Sent?' }),
        defineField({ name: 'template', type: 'string', title: 'Template used' }),
        defineField({ name: 'skippedReason', type: 'string', title: 'Not sent because' }),
        defineField({ name: 'sentAt', type: 'datetime', title: 'Sent at' }),
      ],
    }),
    defineField({
      name: 'handled',
      title: 'Handled by KP?',
      type: 'boolean',
      initialValue: false,
      description: 'Tick once you have personally dealt with this email.',
    }),
    defineField({
      name: 'submission',
      title: 'Linked submission',
      type: 'reference',
      to: [{ type: 'researchSubmission' }],
      readOnly: true,
    }),
  ],
  orderings: [
    { title: 'Newest first', name: 'receivedDesc', by: [{ field: 'receivedAt', direction: 'desc' }] },
  ],
  preview: {
    select: { title: 'subject', from: 'fromEmail', category: 'category', handled: 'handled' },
    prepare({ title, from, category, handled }) {
      return {
        title: title || '(no subject)',
        subtitle: `${handled ? '✅' : '⏳'} ${category ?? 'unclassified'} · ${from ?? ''}`,
      }
    },
  },
})
