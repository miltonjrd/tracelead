import type { ReactNode } from 'react';
import { cssUrl } from '../../lib/assets.js';

/** The stylesheet of every Next screen under /admin; the menu changes with the address, so the app draws it. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <link rel="stylesheet" href={cssUrl()} />
      <link rel="manifest" href="/manifest.webmanifest" />
      {children}
    </>
  );
}
