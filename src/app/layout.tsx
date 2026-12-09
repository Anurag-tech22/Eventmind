import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import type { ReactElement, ReactNode } from 'react';
import { GLOBAL_CSS } from '@/styles/global-css';

/** Static page metadata exported for Next.js document head rendering. */
export const metadata: Metadata = {
  title: 'EventMind – multi-agent event planner',
  description:
    'Three AI agents plan your event: a Mastermind assigns, a Workhorse drafts and a Devil’s Advocate checks every draft.',
};

/** Responsive viewport configuration ensuring standard scaling across devices. */
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

/** Root document shell injecting per-request CSP nonce styles and accessible skip navigation. */
export default async function RootLayout({
  children,
}: {
  readonly children: ReactNode;
}): Promise<ReactElement> {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en">
      <head>
        <style nonce={nonce}>{GLOBAL_CSS}</style>
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
