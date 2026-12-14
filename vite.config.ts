import { type Plugin, defineConfig, loadEnv } from 'vite'

import { foldkit } from '@foldkit/vite-plugin'

// The backend only allows this origin (CORS_ALLOWED_ORIGINS), so the dev and
// preview servers fail instead of silently moving to another port.
const origin = { host: 'localhost', port: 5173, strictPort: true }

// A production build bakes VITE_API_URL into the bundle, and the client falls
// back to localhost without it, so a build that forgot it would deploy fine
// and then fail every request. Fail the build instead.
const requireApiUrl = (apiUrl: string | undefined): URL => {
  if (apiUrl === undefined || apiUrl === '') {
    throw new Error(
      'VITE_API_URL must be set for a production build (see .env.example).',
    )
  }
  try {
    return new URL(apiUrl)
  } catch {
    throw new Error(`VITE_API_URL is not a valid URL: ${apiUrl}`)
  }
}

// Cloudflare serves dist/_headers with the static assets. It is generated
// rather than kept in public/ because the CSP has to name the API origin.
const cloudflareHeaders = (apiOrigin: string): Plugin => ({
  name: 'tulsi:cloudflare-headers',
  apply: 'build',
  generateBundle() {
    const contentSecurityPolicy = [
      "default-src 'self'",
      "script-src 'self'",
      // h.Style is applied through the CSSOM (element.style), which CSP does
      // not restrict, so inline styles need no 'unsafe-inline'.
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      `connect-src 'self' ${apiOrigin}`,
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
    ].join('; ')

    this.emitFile({
      type: 'asset',
      fileName: '_headers',
      source: [
        '/*',
        `  Content-Security-Policy: ${contentSecurityPolicy}`,
        '  X-Content-Type-Options: nosniff',
        '  X-Frame-Options: DENY',
        '  Referrer-Policy: strict-origin-when-cross-origin',
        '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
        '',
        // Vite puts a content hash in every file name under /assets, so a
        // changed file always gets a new URL and these can be cached forever.
        '/assets/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
      ].join('\n'),
    })
  },
})

export default defineConfig(({ command, mode }) => {
  const isProductionBuild = command === 'build' && mode === 'production'
  const apiUrl = isProductionBuild
    ? requireApiUrl(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL)
    : undefined

  return {
    plugins: [
      foldkit(),
      ...(apiUrl === undefined ? [] : [cloudflareHeaders(apiUrl.origin)]),
    ],
    server: origin,
    preview: origin,
    optimizeDeps: {
      entries: ['src/entry.ts'],
    },
  }
})
