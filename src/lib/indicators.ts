/**
 * EconoLens — Indicator data (single source of truth)
 *
 * Both /api/indicators and the homepage "Live Macro" sidebar call this same
 * function. Previously the homepage had its own third hardcoded copy of
 * GDP/CPI/Repo/USD-INR values that never changed, separate from this file's
 * predecessor and separate from src/app/page.tsx's own literal array — see
 * the 2026-07-08 ops audit. This file removes that duplication.
 *
 * 2026-07-16: added `slug` + `source`/`sourceUrl` metadata and
 * getIndicatorBySlug()/fetchFredSeriesHistory() to back the new
 * /indicators/[slug] detail pages, without touching getIndicators()'s
 * existing behavior (still used by /api/indicators and the homepage).
 */

import { sanityClient } from '@/lib/sanity'
import { getFredObservations } from '@/lib/fred'

const FRED_SOURCE = 'Federal Reserve Bank of St. Louis (FRED)'
const fredSourceUrl = (seriesId: string) => `https://fred.stlouisfed.org/series/${seriesId}`

const FRED_SERIES: { id: string; slug: string; name: string; unit: string; country: string; category: string; units?: string }[] = [
  { id: 'GDPC1', slug: 'us-real-gdp', name: 'US Real GDP', unit: 'Billions USD', country: 'US', category: 'GDP' },
  // 2026-12-04: shown as inflation (% change from a year ago, FRED units=pc1), not the raw index level.
  { id: 'CPIAUCSL', slug: 'us-cpi', name: 'US CPI Inflation', unit: '% y/y', country: 'US', category: 'Inflation', units: 'pc1' },
  { id: 'UNRATE', slug: 'us-unemployment', name: 'US Unemployment', unit: '%', country: 'US', category: 'Employment' },
  { id: 'FEDFUNDS', slug: 'fed-funds-rate', name: 'Fed Funds Rate', unit: '%', country: 'US', category: 'Monetary Policy' },
  { id: 'DGS10', slug: 'us-10y-treasury', name: 'US 10Y Treasury', unit: '%', country: 'US', category: 'Rates' },
  { id: 'DEXINUS', slug: 'usd-inr-exchange-rate', name: 'USD/INR Exchange Rate', unit: 'INR per USD', country: 'IN', category: 'Forex' },
  { id: 'DCOILWTICO', slug: 'crude-oil-wti', name: 'Crude Oil (WTI)', unit: 'USD/barrel', country: 'Global', category: 'Commodities' },
  // Gold (GOLDAMGBD228NLBM) removed 2026-11-13: FRED discontinued its LBMA gold series, so it always
  // rendered as N/A. Replaced with Brent crude, which FRED still updates daily.
  { id: 'DCOILBRENTEU', slug: 'crude-oil-brent', name: 'Crude Oil (Brent)', unit: 'USD/barrel', country: 'Global', category: 'Commodities' },
]

// No free, FRED-style live JSON API exists for RBI/MOSPI data, so India
// indicators are manually maintained rather than faked as live. Each entry
// carries its own `date` and `isStatic: true` so the UI can label it
// honestly instead of claiming "Updated hourly" for data that isn't.
// Last manually verified: 2026-12-04. `date` = official release date of the
// figure shown (week-ended date for forex reserves); the reference period is
// noted in the comment on each line.
const INDIA_STATIC = [
  // Q2 FY2026-27 (Jul–Sep 2026) real GDP, YoY (MoSPI press note, 30 Nov 2026); Q1 7.8%
  { id: 'IN_GDP', slug: 'india-gdp-growth', name: 'India GDP Growth', value: '7.9', unit: '%', country: 'IN', category: 'GDP', change: 0.1, trend: 'up' as const, date: '2026-11-30', isStatic: true, source: 'Ministry of Statistics & Programme Implementation (MoSPI)', sourceUrl: 'https://www.mospi.gov.in' },
  // October 2026 all-India CPI (base 2024=100), YoY, provisional; September 2026 final 5.54%
  { id: 'IN_CPI', slug: 'india-cpi-inflation', name: 'India CPI Inflation', value: '6.09', unit: '%', country: 'IN', category: 'Inflation', change: 0.55, trend: 'up' as const, date: '2026-11-12', isStatic: true, source: 'Ministry of Statistics & Programme Implementation (MoSPI)', sourceUrl: 'https://www.mospi.gov.in' },
  // 64th MPC meeting, 2–4 Dec 2026: +50 bps from 5.50% (SDF 5.75%, MSF/Bank Rate 6.25%)
  { id: 'IN_REPO', slug: 'rbi-repo-rate', name: 'RBI Repo Rate', value: '6.00', unit: '%', country: 'IN', category: 'Monetary Policy', change: 0.5, trend: 'up' as const, date: '2026-12-04', isStatic: true, source: 'Reserve Bank of India', sourceUrl: 'https://www.rbi.org.in' },
  // PLFS monthly bulletin, October 2026, CWS age 15+ (released 16 Nov 2026); September 5.0%
  { id: 'IN_UNEMP', slug: 'india-unemployment', name: 'India Unemployment', value: '4.9', unit: '%', country: 'IN', category: 'Employment', change: -0.1, trend: 'down' as const, date: '2026-11-16', isStatic: true, source: 'MoSPI — Periodic Labour Force Survey (PLFS)', sourceUrl: 'https://www.mospi.gov.in' },
  // October 2026 merchandise trade balance (exports 49.47, imports 89.35, released 13 Nov 2026); September -30.21 Bn USD
  { id: 'IN_TRADE', slug: 'india-trade-balance', name: 'India Trade Balance', value: '-39.88', unit: 'Bn USD', country: 'IN', category: 'Trade', change: -9.67, trend: 'down' as const, date: '2026-11-13', isStatic: true, source: 'Ministry of Commerce & Industry', sourceUrl: 'https://commerce.gov.in' },
  // Week ended 20 Nov 2026 (RBI Weekly Statistical Supplement, 27 Nov 2026); prior week 705.342
  { id: 'IN_FOREX', slug: 'india-forex-reserves', name: 'India Forex Reserves', value: '700.9', unit: 'Bn USD', country: 'IN', category: 'Forex', change: -4.44, trend: 'down' as const, date: '2026-11-20', isStatic: true, source: 'Reserve Bank of India', sourceUrl: 'https://www.rbi.org.in' },
]

export const INDICATOR_COUNT = FRED_SERIES.length + INDIA_STATIC.length // 14
export const INDICATOR_REGION_LABEL = 'the US, India, and global commodity markets'

async function fetchFredSeries(seriesId: string, units?: string) {
  const apiKey = process.env.FRED_API_KEY
  if (!apiKey) return null
  try {
    const res = await fetch(
      `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=2${units ? `&units=${units}` : ''}`,
      { next: { revalidate: 3600 } }
    )
    if (!res.ok) return null
    const data = await res.json()
    const obs = data.observations?.filter((o: any) => o.value !== '.') || []
    if (obs.length === 0) return null
    const latest = parseFloat(obs[0].value)
    const prev = obs[1] ? parseFloat(obs[1].value) : latest
    return {
      value: latest.toFixed(2),
      change: parseFloat((latest - prev).toFixed(2)),
      trend: latest > prev ? 'up' : latest < prev ? 'down' : 'stable',
      date: obs[0].date,
    }
  } catch {
    return null
  }
}

/**
 * Pulls real history (not just the latest 2 points) for a trendline chart
 * on the indicator detail page. Returns [] (not an error) if FRED_API_KEY
 * isn't set or the request fails, so the page can render a clean
 * "history unavailable" state rather than crashing or faking data.
 */
export async function fetchFredSeriesHistory(
  seriesId: string,
  limit = 90,
  units?: string
): Promise<{ date: string; value: number }[]> {
  const apiKey = process.env.FRED_API_KEY
  if (!apiKey) return []
  try {
    const res = await fetch(
      `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=${limit}${units ? `&units=${units}` : ''}`,
      { next: { revalidate: 3600 } }
    )
    if (!res.ok) return []
    const data = await res.json()
    const obs = (data.observations || []).filter((o: any) => o.value !== '.')
    return obs
      .map((o: any) => ({ date: o.date, value: parseFloat(o.value) }))
      .reverse() // API returns desc; chart wants ascending (oldest → newest)
  } catch {
    return []
  }
}

export async function getIndicators() {
  const indicators: any[] = [...INDIA_STATIC]

  await Promise.all(
    FRED_SERIES.map(async (series) => {
      const data = await fetchFredSeries(series.id, series.units)
      indicators.push({
        id: series.id,
        slug: series.slug,
        name: series.name,
        value: data?.value ?? 'N/A',
        unit: series.unit,
        country: series.country,
        category: series.category,
        change: data?.change ?? 0,
        trend: data?.trend ?? 'stable',
        date: data?.date,
        isStatic: false,
        source: FRED_SOURCE,
        sourceUrl: fredSourceUrl(series.id),
      })
    })
  )

  return indicators
}

export interface IndicatorDetail {
  id: string
  slug: string
  name: string
  unit: string
  country: string
  category: string
  isStatic: boolean
  points: { date: string; value: number }[]
  latestValue: number | null
  latestDate: string | null
  change: number
  trend: 'up' | 'down' | 'stable'
  source: string
  sourceUrl: string
}

export async function getAllIndicatorSlugs(): Promise<string[]> {
  return [...FRED_SERIES.map((s) => s.slug), ...INDIA_STATIC.map((s) => s.slug)]
}

/**
 * Single-indicator lookup backing /indicators/[slug]. FRED-backed series get
 * real history (subject to FRED_API_KEY being set); India series remain
 * honest single-point snapshots — no fabricated trendline for data that
 * isn't actually tracked over time yet.
 */
export async function getIndicatorBySlug(slug: string): Promise<IndicatorDetail | null> {
  const fredEntry = FRED_SERIES.find((s) => s.slug === slug)
  if (fredEntry) {
    const history = await fetchFredSeriesHistory(fredEntry.id, 90, fredEntry.units)
    const latest = history[history.length - 1]
    const prev = history[history.length - 2]
    const change = latest && prev ? parseFloat((latest.value - prev.value).toFixed(2)) : 0
    const trend = !latest || !prev ? 'stable' : latest.value > prev.value ? 'up' : latest.value < prev.value ? 'down' : 'stable'
    return {
      id: fredEntry.id,
      slug: fredEntry.slug,
      name: fredEntry.name,
      unit: fredEntry.unit,
      country: fredEntry.country,
      category: fredEntry.category,
      isStatic: false,
      points: history,
      latestValue: latest?.value ?? null,
      latestDate: latest?.date ?? null,
      change,
      trend,
      source: FRED_SOURCE,
      sourceUrl: fredSourceUrl(fredEntry.id),
    }
  }

  const staticEntry = INDIA_STATIC.find((s) => s.slug === slug)
  if (staticEntry) {
    const value = parseFloat(staticEntry.value)
    return {
      id: staticEntry.id,
      slug: staticEntry.slug,
      name: staticEntry.name,
      unit: staticEntry.unit,
      country: staticEntry.country,
      category: staticEntry.category,
      isStatic: true,
      points: [{ date: staticEntry.date, value }],
      latestValue: value,
      latestDate: staticEntry.date,
      change: staticEntry.change,
      trend: staticEntry.trend,
      source: staticEntry.source,
      sourceUrl: staticEntry.sourceUrl,
    }
  }

  return getCmsIndicator(slug)
}

/**
 * 2026-12-04: articles link to indicator pages by the slugs of the
 * economicIndicator documents in Sanity (the same documents that feed
 * in-article charts). Only the 14 indicators above had pages, so those links
 * returned 404. Any other published economicIndicator now gets a page too,
 * using its manual observations, or FRED (with its units/frequency settings).
 * Slugs that duplicate an indicator above are redirected in next.config.mjs.
 */
const CMS_UNIT_LABELS: Record<string, string> = { '$': 'Bn USD', '% change from a year earlier': '% y/y' }
const CMS_CATEGORY_LABELS: Record<string, string> = {
  'interest-rate': 'Monetary Policy',
  inflation: 'Inflation',
  gdp: 'GDP',
  trade: 'Trade',
  employment: 'Employment',
}
const CMS_COUNTRY_LABELS: Record<string, string> = { GLOBAL: 'Global', EU: 'Euro Area', GB: 'UK' }

async function getCmsIndicator(slug: string): Promise<IndicatorDetail | null> {
  // Illustration series used in study guides (e.g. the 1992 minimum-wage case study) are not indicators.
  if (slug.startsWith('ck-')) return null
  let doc: any = null
  try {
    doc = await sanityClient.fetch(
      `*[_type == "economicIndicator" && slug.current == $slug && !(_id in path("drafts.**"))][0]{
        name, "slug": slug.current, unit, country, indicatorType, description,
        fredSeriesId, fredUnits, fredFrequency, sourceUrl, observations
      }`,
      { slug },
      { next: { revalidate: 3600 } } as any
    )
  } catch {
    return null
  }
  if (!doc) return null

  let points: { date: string; value: number }[] = []
  let source = FRED_SOURCE
  if (Array.isArray(doc.observations) && doc.observations.length > 0) {
    points = doc.observations
      .filter((o: any) => o?.date && typeof o.value === 'number')
      .map((o: any) => ({ date: o.date as string, value: o.value as number }))
      .sort((a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date))
    source = doc.description?.match(/Source:\s*([^.]+)/)?.[1]?.trim() || 'Official releases'
  } else if (doc.fredSeriesId) {
    const obs = await getFredObservations(doc.fredSeriesId, {
      start: '2015-01-01',
      units: doc.fredUnits || undefined,
      frequency: doc.fredFrequency || undefined,
    })
    points = (obs ?? []).map((o) => ({ date: o.date, value: Number(o.value.toFixed(2)) }))
  }

  const latest = points[points.length - 1]
  const prev = points[points.length - 2]
  const change = latest && prev ? parseFloat((latest.value - prev.value).toFixed(2)) : 0
  const trend = !latest || !prev ? 'stable' : latest.value > prev.value ? 'up' : latest.value < prev.value ? 'down' : 'stable'
  const category = CMS_CATEGORY_LABELS[doc.indicatorType] ?? 'Indicator'
  // Some chart series are named by country only ("Japan"); give the page a full title.
  const name = category === 'GDP' && !/gdp/i.test(doc.name) ? `${doc.name} Real GDP Growth` : doc.name

  return {
    id: doc.fredSeriesId || doc.slug,
    slug: doc.slug,
    name,
    unit: CMS_UNIT_LABELS[doc.unit] ?? doc.unit ?? '',
    country: CMS_COUNTRY_LABELS[doc.country] ?? doc.country ?? '',
    category,
    isStatic: false,
    points,
    latestValue: latest?.value ?? null,
    latestDate: latest?.date ?? null,
    change,
    trend,
    source,
    sourceUrl: doc.sourceUrl || (doc.fredSeriesId ? fredSourceUrl(doc.fredSeriesId) : ''),
  }
}
