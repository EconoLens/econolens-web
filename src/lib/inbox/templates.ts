/**
 * EconoLens inbox automation — fixed reply templates.
 *
 * Every automatic reply is one of these templates with only the sender's
 * name and a reference number filled in. No model-written text is ever sent
 * to a sender. Wording rules: EconoLens is a global publication; a Research
 * Brief is editor-reviewed (never call it peer-reviewed or a journal); no
 * acceptance fee, ever.
 */

import { DECLARATION_LINE } from './guards'

export type TemplateId =
  | 'submission_received'
  | 'submission_received_need_declaration'
  | 'submission_missing_file'
  | 'partnership'
  | 'enquiry'
  | 'feedback'

export interface RenderedReply {
  text: string
  html: string
}

const SIGN_OFF = `Warm regards,
EconoLens Editorial Desk
https://www.econolens.co.in`

const GUIDELINES_SHORT = `Research Brief guidelines (short version):
• 1,200–1,800 words, in plain language, summarising your own thesis or research results.
• Structure: Research Question → Data & Method → Key Findings (1–2 tables or charts from your own results) → Policy Implication → link to the full thesis.
• Send it as a PDF or Word (.docx) attachment, with your name, university, country and degree status in the email.
• Original writing only — please don't paste the thesis abstract or chapters as they are.
• Research Briefs are reviewed by the EconoLens editors. There is no fee at any stage.`

function greet(name?: string) {
  const first = (name || '').trim().split(/\s+/)[0]
  return first ? `Dear ${first},` : 'Hello,'
}

function render(text: string): RenderedReply {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const linked = esc.replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
  return {
    text,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#1a1a1a">${linked.replace(/\n/g, '<br>')}</div>`,
  }
}

export function renderReply(id: TemplateId, vars: { name?: string; reference?: string }): RenderedReply {
  const hello = greet(vars.name)
  const ref = vars.reference ? `Your reference number is ${vars.reference}. Please quote it in any reply.\n\n` : ''

  switch (id) {
    case 'submission_received':
      return render(`${hello}

Thank you for sending your Research Brief to EconoLens. We have received your manuscript and your declaration.

${ref}What happens next: an EconoLens editor will read your brief and reply within 10 working days — either with suggested edits, or to let you know it is not a fit for us this time. If we publish it, it will carry your name and affiliation, and you will see the final version before it goes live.

${SIGN_OFF}`)

    case 'submission_received_need_declaration':
      return render(`${hello}

Thank you for sending your Research Brief to EconoLens. We have received your manuscript.

${ref}One step is still needed before an editor can start: please reply to this email with the following line copied exactly:

"${DECLARATION_LINE}"

The licence is non-exclusive, so you keep all rights to your work and remain free to publish it elsewhere. Once we have your declaration, an editor will reply within 10 working days.

${SIGN_OFF}`)

    case 'submission_missing_file':
      return render(`${hello}

Thank you for your interest in publishing a Research Brief on EconoLens.

We could not find a PDF or Word (.docx) manuscript attached to your email. Please reply with the file attached, along with the declaration below.

${GUIDELINES_SHORT}

Declaration (please copy this line into your email):
"${DECLARATION_LINE}"

${SIGN_OFF}`)

    case 'partnership':
      return render(`${hello}

Thank you for reaching out to EconoLens about working together. Your message has been passed to the person who handles partnerships, and you can expect a reply within 3 working days.

${ref}${SIGN_OFF}`)

    case 'feedback':
      return render(`${hello}

Thank you for writing to us about our content. Accuracy matters to us, and every correction request is checked by an editor against the original source. If a change is needed, we will update the article and record it on our corrections page: https://www.econolens.co.in/corrections

${SIGN_OFF}`)

    case 'enquiry':
    default:
      return render(`${hello}

Thank you for contacting EconoLens. We have received your message and will reply within 2 working days.

${SIGN_OFF}`)
  }
}
