/**
 * bynh.sa — Next.js server (public site + admin at admin.bynh.sa), behind nginx.
 * Public pages are pre-rendered/cached HTML; the admin and APIs are dynamic.
 */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  // legacy Adobe Flash/Acrobat cross-domain policy: deny. No cost; closes a scanner flag.
  // (COEP and a same-origin CORP are left off on purpose: our public images and OG previews are meant to
  //  be embeddable, and COEP would break the SBC seal iframe, and the bynh.sa media fallback.)
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  // what a CSP can enforce without a per-request nonce (public pages are cached HTML): no plugins, no <base> hijack,
  // no framing by other sites, forms post only here, http sub-resources upgraded. The admin adds its own strict
  // nonce-based CSP on top (middleware.ts).
  { key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'; upgrade-insecure-requests" },
];

const nextConfig = {
  trailingSlash: true,
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  serverExternalPackages: ['@node-rs/argon2', 'sharp'],
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  async headers() {
    // static files the browser may keep (nginx sets the same on the server): design assets a week fresh then revalidated
    // in the background (css/js carry ?v= cache-busting), site images a month
    const assets = [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }];
    return [
      { source: '/:path((?!wp-content/uploads/).*)', headers: securityHeaders },   // uploads set their own, stricter ones
      { source: '/wp-content/uploads/:path*', headers: securityHeaders.filter((h) => !['Content-Security-Policy', 'X-Content-Type-Options'].includes(h.key)) },
      { source: '/assets/:path*', headers: assets },
      { source: '/img/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=31536000' }] },
    ];
  },
  async redirects() {
    return [
      { source: '/sitemap.xml', destination: '/sitemap_index.xml', permanent: true },
      { source: '/comments/feed', destination: '/feed/', permanent: true },
      { source: '/feed/rss', destination: '/feed/', permanent: true },
      { source: '/feed/rss2', destination: '/feed/', permanent: true },
      { source: '/feed/atom', destination: '/feed/', permanent: true },
    ];
  },
};
export default nextConfig;
