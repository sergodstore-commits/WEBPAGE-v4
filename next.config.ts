import type { NextConfig } from 'next';
const privateFiles = [
  './.data/**/*',
  './s/**/*',
  './ij/**/*',
  './.env*',
  './tests/**/*',
  './android/**/*',
  './.git/**/*',
  './.agents/**/*',
  './.codex/**/*',
  './.next-e2e/**/*',
];
const config: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'sharp'],
  outputFileTracingIncludes: {
    '/api/**/*': ['./db/migrations/**/*'],
    '/admin/agenda': ['./db/migrations/**/*'],
  },
  outputFileTracingExcludes: {
    '/*': privateFiles,
    '/api/**/*': privateFiles,
  },
  async redirects() {
    return [
      {
        source: '/downloads/sergod-agenda-1.0.0.apk',
        destination: '/downloads/sergod-agenda-1.0.1.apk',
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/downloads/sergod-agenda-1.0.1.apk',
        headers: [
          { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
          { key: 'Content-Disposition', value: 'attachment; filename="sergod-agenda-1.0.1.apk"' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=300' }],
      },
      {
        source: '/admin/agenda/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      {
        source: '/api/admin/agenda/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/agenda-sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/admin/agenda' },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        source: '/admin/agenda/:path*',
        headers: [
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=()' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};
export default config;
