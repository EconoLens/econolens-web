/**
 * EconoLens — info@ inbox automation endpoint.
 *
 * Called by Vercel Cron (see vercel.json), which sends
 * `Authorization: Bearer $CRON_SECRET` automatically. Any other caller
 * must send the same header; everything else gets 401.
 *
 *   GET /api/cron/inbox            → normal run
 *   GET /api/cron/inbox?dry=1      → read + classify only: no replies, no
 *                                    Sanity writes, mailbox untouched. Use it
 *                                    to preview what the automation would do.
 *
 * Logic lives in src/lib/inbox/processInbox.ts.
 */

import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { loadInboxConfig } from '@/lib/inbox/config'
import { processInbox } from '@/lib/inbox/processInbox'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const got = req.headers.get('authorization') || ''
  const want = `Bearer ${secret}`
  const a = Buffer.from(got)
  const b = Buffer.from(want)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 })

  const { config, missing } = loadInboxConfig()
  if (!config) return NextResponse.json({ ok: false, error: `missing env: ${missing.join(', ')}` }, { status: 500 })

  const dryRun = new URL(req.url).searchParams.get('dry') === '1'
  try {
    const report = await processInbox(config, { dryRun })
    return NextResponse.json(report, { status: report.ok ? 200 : 500 })
  } catch (err) {
    console.error('[inbox] run failed:', err)
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 })
  }
}
