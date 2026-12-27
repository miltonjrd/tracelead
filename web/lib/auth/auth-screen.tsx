import type { ReactNode } from 'react';
import { cssUrl } from '../assets.js';

/** The frame of the screens shown without the menu: the brand on top and one card. */
export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <>
      <link rel="stylesheet" href={cssUrl()} />
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="icon" href="/static/icon.svg" type="image/svg+xml" />
      <main className="container">
        <a className="brand brand-solo" href="/">
          <img src="/static/icon.svg" alt="" width={24} height={24} />
          TraceLead
        </a>
        {children}
      </main>
    </>
  );
}
