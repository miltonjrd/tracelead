import { connection } from 'next/server.js';
import type { ReactNode } from 'react';
import './tailwind.css';

export const metadata = { title: 'WhatsApp · TraceLead' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // A nonce only exists per request, so no page can be prerendered.
  await connection();
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
