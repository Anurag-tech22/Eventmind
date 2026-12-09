/** Options used when constructing a route's Content-Security-Policy header. */
export interface CspOptions {
  readonly isDev: boolean;
  readonly nonce?: string;
  readonly styleHash?: string;
}

/** Key/value header tuple returned for Next.js and middleware configuration. */
export interface HeaderEntry {
  readonly key: string;
  readonly value: string;
}

/** Builds a strict Content-Security-Policy header using nonces for dynamic SSR or hashes statically. */
export function buildCsp({ isDev, nonce, styleHash }: CspOptions): string {
  const scriptDirectives = ["'self'"];
  if (nonce !== undefined) scriptDirectives.push(`'nonce-${nonce}'`, "'strict-dynamic'");
  if (isDev) scriptDirectives.push("'unsafe-inline'", "'unsafe-eval'");

  const styleDirectives = ["'self'"];
  if (isDev) {
    styleDirectives.push("'unsafe-inline'");
  } else {
    if (nonce !== undefined) styleDirectives.push(`'nonce-${nonce}'`);
    if (styleHash !== undefined) styleDirectives.push(`'sha256-${styleHash}'`);
  }

  return [
    "default-src 'self'",
    `script-src ${scriptDirectives.join(' ')}`,
    `style-src ${styleDirectives.join(' ')}`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Returns the standard security headers applied across all application routes. */
export function securityHeaders(csp: string): HeaderEntry[] {
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
    { key: 'X-DNS-Prefetch-Control', value: 'off' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  ];
}
