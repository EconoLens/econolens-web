/**
 * EconoLens — Research Brief submission
 *
 * Created automatically when an email to info@econolens.co.in is classified
 * as a Research Brief submission. Holds the manuscript file(s), the details
 * the inbox automation could read from the email, and an automated pre-check
 * of the manuscript against the submission guidelines.
 *
 * The pre-check is advice for the editor only. Nothing is published from here
 * automatically: an accepted brief is written up as an `article` and goes
 * through the normal preview → KP approval → publish flow.
 */

import { defineField, defineType } from 'sanity'

export const SUBMISSION_STATUSES = [
  { title: '📥 Received', value: 'received' },
  { title: '🤖 Pre-checked', value: 'prechecked' },
  { title: '✏️ Revision requested', value: 'needs_revision' },
  { title: '👀 Under editor review', value: 'under_review' },
  { title: '✅ Accepted', value: 'accepted' },
  { title: '❌ Declined', value: 'declined' },
  { title: '🌐 Published', value: 'published' },
]

export default defineType({
  name: 'researchSubmission',
  title: 'Research Brief Submissions',
  type: 'document',
  groups: [
    { name: 'author', title: 'Author', default: true },
    { name: 'brief', title: 'Brief' },
    { name: 'check', title: 'Pre-check' },
    { name: 'editor', title: 'Editor' },
  ],
  fields: [
    defineField({
      name: 'reference',
      title: 'Reference number',
      type: 'string',
      group: 'author',
      readOnly: true,
      description: 'Sent to the author (e.g. EL-RB-3F9A2C). Replies quoting it are attached to this submission.',
    }),
    // ── Author ────────────────────────────────────────────────────────────
    defineField({ name: 'authorName', title: 'Author name', type: 'string', group: 'author' }),
    defineField({ name: 'authorEmail', title: 'Author email (private)', type: 'string', group: 'author' }),
    defineField({ name: 'institution', title: 'University / institution', type: 'string', group: 'author' }),
    defineField({ name: 'country', title: 'Country', type: 'string', group: 'author' }),
    defineField({
      name: 'degreeStatus',
      title: 'Degree status',
      type: 'string',
      group: 'author',
      options: {
        list: [
          { title: 'PhD awarded', value: 'phd_awarded' },
          { title: 'PhD submitted', value: 'phd_submitted' },
          { title: 'PhD in progress', value: 'phd_ongoing' },
          { title: 'MPhil / Master’s', value: 'masters' },
          { title: 'Other / unknown', value: 'other' },
        ],
      },
    }),
    defineField({
      name: 'contributor',
      title: 'Contributor profile',
      type: 'reference',
      to: [{ type: 'contributor' }],
      group: 'author',
      description: 'Link or create once the brief is accepted (used for the byline).',
    }),

    // ── Brief ─────────────────────────────────────────────────────────────
    defineField({ name: 'briefTitle', title: 'Brief title', type: 'string', group: 'brief' }),
    defineField({ name: 'thesisTitle', title: 'Thesis title', type: 'string', group: 'brief' }),
    defineField({ name: 'thesisUrl', title: 'Full thesis link (repository)', type: 'url', group: 'brief' }),
    defineField({ name: 'emailNote', title: 'Author’s covering note', type: 'text', rows: 6, group: 'brief', readOnly: true }),
    defineField({
      name: 'manuscripts',
      title: 'Manuscript file(s)',
      type: 'array',
      group: 'brief',
      of: [{ type: 'file', options: { accept: '.pdf,.docx' } }],
    }),
    defineField({ name: 'wordCount', title: 'Word count (manuscript)', type: 'number', group: 'brief', readOnly: true }),
    defineField({
      name: 'declarationConfirmed',
      title: 'Author declaration received?',
      type: 'boolean',
      group: 'brief',
      initialValue: false,
      description:
        'Originality, right to publish, no conflict with a journal/university policy, consent to a non-exclusive licence. Auto-ticked only if the email contains the exact declaration line; otherwise confirm by reply.',
    }),

    // ── Automated pre-check ───────────────────────────────────────────────
    defineField({
      name: 'precheck',
      title: 'Automated pre-check',
      type: 'object',
      group: 'check',
      readOnly: true,
      description: 'Advisory only. The editor decides.',
      fields: [
        defineField({
          name: 'verdict',
          type: 'string',
          title: 'Verdict',
          options: {
            list: [
              { title: 'Ready for editor', value: 'ready' },
              { title: 'Needs revision', value: 'revise' },
              { title: 'Out of scope', value: 'out_of_scope' },
              { title: 'Could not read file', value: 'unreadable' },
            ],
          },
        }),
        defineField({ name: 'score', type: 'number', title: 'Score (0–10)' }),
        defineField({ name: 'summary', type: 'text', rows: 4, title: 'What the brief says' }),
        defineField({ name: 'strengths', type: 'array', of: [{ type: 'string' }], title: 'Strengths' }),
        defineField({ name: 'issues', type: 'array', of: [{ type: 'string' }], title: 'Issues to fix' }),
        defineField({ name: 'checkedAt', type: 'datetime', title: 'Checked at' }),
      ],
    }),

    // ── Editor ────────────────────────────────────────────────────────────
    defineField({
      name: 'status',
      title: 'Status',
      type: 'string',
      group: 'editor',
      options: { list: SUBMISSION_STATUSES, layout: 'dropdown' },
      initialValue: 'received',
    }),
    defineField({ name: 'editorNotes', title: 'Editor notes (private)', type: 'text', rows: 5, group: 'editor' }),
    defineField({
      name: 'article',
      title: 'Published article',
      type: 'reference',
      to: [{ type: 'article' }],
      group: 'editor',
    }),
    defineField({ name: 'receivedAt', title: 'Received at', type: 'datetime', group: 'editor', readOnly: true }),
  ],
  orderings: [
    { title: 'Newest first', name: 'receivedDesc', by: [{ field: 'receivedAt', direction: 'desc' }] },
  ],
  preview: {
    select: { title: 'briefTitle', author: 'authorName', status: 'status', verdict: 'precheck.verdict' },
    prepare({ title, author, status, verdict }) {
      return {
        title: title || '(untitled submission)',
        subtitle: `${status ?? 'received'} · pre-check: ${verdict ?? '—'} · ${author ?? ''}`,
      }
    },
  },
})
