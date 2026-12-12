/**
 * EconoLens — Sanity Schema Registry
 * Register ALL schemas here. Order determines Sanity Studio sidebar order.
 */

import article from './article'
import contributor from './contributor'
import category from './category'
import economicIndicator from './economicIndicator'
import siteSettings from './siteSettings'
import product from './product'
import researchSubmission from './researchSubmission'
import inboundEmail from './inboundEmail'

export const schemaTypes = [
  // Content (most used — shown first)
  article,
  category,

  // People
  contributor,

  // Research Briefs intake + info@ inbox (written by /api/cron/inbox)
  researchSubmission,
  inboundEmail,

  // Data / Product
  economicIndicator,
  product,

  // Config (shown last)
  siteSettings,
]
