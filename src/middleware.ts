import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// AdSense consent (2026-12-04): Google requires a Google-certified CMP (IAB TCF) to serve
// personalised ads in the EEA, the UK and Switzerland. Visitors from those regions get
// Google's own consent message (AdSense > Privacy & messaging > European regulations),
// so our banner in CookieConsent.tsx must stay hidden for them. Vercel puts the visitor's
// country in x-vercel-ip-country; we pass the region to the client in a cookie.
const CONSENT_REGION_COOKIE = "el_region";
const TCF_COUNTRIES = new Set([
  // EU 27
  "AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IE","IT","LV","LT",
  "LU","MT","NL","PL","PT","RO","SK","SI","ES","SE",
  // Rest of EEA, plus UK and Switzerland
  "IS","LI","NO","GB","CH",
]);

const isPublicRoute = createRouteMatcher([
  '/',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/articles(.*)',
  '/news(.*)',
  '/about(.*)',
  '/pricing(.*)',
  '/privacy(.*)',
  '/terms(.*)',
  '/disclaimer(.*)',
  '/research(.*)',
  '/papers(.*)',
  '/shop(.*)',
  '/refund-policy',
  '/delivery-policy',
  '/indicators(.*)',
  '/study(.*)',
  '/studio(.*)',
  '/dashboard(.*)',
  '/subscribe(.*)',
  '/api/webhooks(.*)',
  '/api/indicators(.*)',
  '/api/newsletter(.*)',
  // Inbox automation cron. Not public in practice: the route itself rejects any
  // request without `Authorization: Bearer $CRON_SECRET` (sent by Vercel Cron).
  '/api/cron(.*)',
  '/sitemap.xml',
  '/robots.txt',
  '/llms.txt',
  '/contact(.*)',
  '/editorial-policy(.*)',
  '/connect(.*)',
  '/authors(.*)',
  '/corrections(.*)',
  '/fact-checking-methodology(.*)',
  ]);

// Only API routes are protected here. Pages have no sign-in requirement (accounts
// were removed 2026-10-10), and protecting unlisted page paths made every unknown
// URL, and the root /opengraph-image, return a 500 instead of the 404 page.
const isApiRoute = createRouteMatcher(['/api(.*)', '/trpc(.*)']);

export default clerkMiddleware(async (auth, request) => {
  if (isApiRoute(request) && !isPublicRoute(request)) {
    await auth.protect();
  }
  if (!isApiRoute(request) && !request.cookies.has(CONSENT_REGION_COOKIE)) {
    const country = (request.headers.get("x-vercel-ip-country") || "").toUpperCase();
    const response = NextResponse.next();
    response.cookies.set(CONSENT_REGION_COOKIE, TCF_COUNTRIES.has(country) ? "tcf" : "other", {
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      sameSite: "lax",
    });
    return response;
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|xml|txt)).*)",
    "/(api|trpc)(.*)",
    ],
};
