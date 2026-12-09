import { createHash } from 'node:crypto';
import type { NextConfig } from 'next';
import { buildCsp, securityHeaders } from './src/lib/csp';
import { GLOBAL_CSS } from './src/styles/global-css';

const isDev = process.env.NODE_ENV === 'development';
const styleHash = createHash('sha256').update(GLOBAL_CSS).digest('base64');
const fallbackCsp = buildCsp({ isDev, styleHash });

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: import.meta.dirname,
  headers() {
    return Promise.resolve([
      {
        source: '/:path*',
        headers: securityHeaders(fallbackCsp),
      },
    ]);
  },
};

export default config;
