import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GLOBAL_CSS } from '@/styles/global-css';

export const metadata: Metadata = {
  title: 'EventMind – multi-agent event planner',
  description:
    'Three AI agents plan your event: a Mastermind assigns, a Workhorse drafts and a Devil’s Advocate checks every draft.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <style>{GLOBAL_CSS}</style>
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
