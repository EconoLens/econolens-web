/** @type {import('next').NextConfig} */
// Build: next build
const nextConfig = {
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
  reactStrictMode: true,
  // Inbox automation (/api/cron/inbox): load these Node mail/document libraries
  // from node_modules at runtime instead of bundling them.
  experimental: {
    serverComponentsExternalPackages: ['imapflow', 'mailparser', 'nodemailer', 'mammoth', 'pdf-parse'],
  },
  // Fixed 2026-08-05: econolens.co.in (apex) and www.econolens.co.in were
  // both live and serving content with no canonical redirect between them.
  // Google Search Console flagged 29 pages as "Duplicate without
  // user-selected canonical" because it couldn't tell which host was
  // authoritative. www is canonical (matches sitemap.ts, robots.ts, and the
  // brand mark in opengraph-image.tsx) — apex now 308s to it. This is a
  // second layer of defense on top of the Vercel-level domain redirect.
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'econolens.co.in' }],
        destination: 'https://www.econolens.co.in/:path*',
        permanent: true,
      },
      // No accounts or subscription plan (KP decision 2026-10-10). The pages stay in
      // the codebase, dormant; visitors are sent home. Temporary (307) so the
      // decision can be reversed without search engines caching it forever.
      { source: '/sign-in/:path*', destination: '/', permanent: false },
      { source: '/sign-up/:path*', destination: '/', permanent: false },
      { source: '/pricing', destination: '/connect', permanent: false },
      { source: '/subscribe', destination: '/connect', permanent: false },
      { source: '/dashboard', destination: '/', permanent: false },
      // Legacy RSS-template article pages (generic filler text + sign-in paywall).
      // Every real article lives at /news/[slug]; nothing links here any more.
      { source: '/articles/:slug', destination: '/articles', permanent: true },
      // Articles link to indicator pages by their CMS slug. Where that indicator
      // already has a page under another slug, send readers there (2026-12-04).
      { source: '/indicators/india-rbi-repo-rate', destination: '/indicators/rbi-repo-rate', permanent: true },
      { source: '/indicators/india-cpi-yoy', destination: '/indicators/india-cpi-inflation', permanent: true },
      { source: '/indicators/usd-inr', destination: '/indicators/usd-inr-exchange-rate', permanent: true },
      { source: '/indicators/brent-crude', destination: '/indicators/crude-oil-brent', permanent: true },
      { source: '/indicators/us-unemployment-rate', destination: '/indicators/us-unemployment', permanent: true },
      { source: '/indicators/us-fed-funds-effective', destination: '/indicators/fed-funds-rate', permanent: true },
      { source: '/indicators/us-cpi-yoy', destination: '/indicators/us-cpi', permanent: true },
    ];
  },
  async headers() {
    return [
      // Generated social images are files, not pages: keep them out of Google's
      // page index (they showed up as "crawled - currently not indexed" and 404s).
      // Not blocked in robots.txt, because social-media crawlers must still fetch them.
      ...['/opengraph-image', '/news/:slug/opengraph-image', '/news/:slug/og-card', '/news/:slug/story-image'].map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      })),
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://checkout.razorpay.com https://js.clerk.io https://*.clerk.accounts.dev https://clerk.econolens.co.in https://www.googletagmanager.com https://challenges.cloudflare.com https://*.googlesyndication.com https://*.googletagservices.com https://*.google.com https://*.gstatic.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com",
              "img-src 'self' data: blob: https:",
             "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://clerk.econolens.co.in https://*.clerk.accounts.dev https://api.razorpay.com https://cdn.sanity.io https://*.api.sanity.io wss://*.api.sanity.io https://*.sanity.io https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://challenges.cloudflare.com https://analytics.google.com https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google",
              "frame-src https://checkout.razorpay.com https://accounts.google.com https://challenges.cloudflare.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google",
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "upgrade-insecure-requests",
            ].join('; '),
          },
        ],
      },
    ];
  },
};
 
export default nextConfig;
