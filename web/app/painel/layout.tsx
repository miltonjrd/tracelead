import { cookies } from 'next/headers.js';
import type { ReactNode } from 'react';
import { resolveSession, SESSION_COOKIE } from '../../../src/services/auth.js';
import { hasAlert, overdueLeads } from '../../../src/services/waits.js';
import { alertFeed } from '../../../src/services/alertFeed.js';
import { formatDateBr, localDate } from '../../../src/lib/time.js';
import { AlertsProvider, SoundBlockedNote } from '../../lib/alerts/alerts-provider.js';
import { cssUrl } from '../../lib/assets.js';
import { db } from '../../lib/db.js';
import { requireStore } from '../../lib/session.js';
import { TopHeader } from '../../lib/top-header.js';
import { PanelNav } from './nav.js';

/** Menu, header and stylesheet of every Next screen under /painel; the screens bring their own `main`. */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const client = await requireStore();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? (await resolveSession(db(), token))?.user : null;
  const now = Date.now();
  // The connection state is the header's to read: the layout does not ask the worker.
  const leads = hasAlert(client) ? alertFeed(await overdueLeads(db(), client, now), true, now).leads : null;
  return (
    <AlertsProvider initial={leads}>
      <link rel="stylesheet" href={cssUrl()} />
      <link rel="manifest" href="/manifest.webmanifest" />
      <div className="shell">
        <aside className="sidebar">
          <a className="brand" href="/">
            <img src="/static/icon.svg" alt="" width={24} height={24} />
            TraceLead
          </a>
          <PanelNav waiting={leads?.length ?? null} />
          <SoundBlockedNote />
        </aside>
        <div className="min-w-0">
          <TopHeader url="/painel/api/whatsapp" nome={client.name} usuario={user?.username ?? ''} data={formatDateBr(localDate(now, client.timezone))} />
          <div className="container">{children}</div>
        </div>
      </div>
    </AlertsProvider>
  );
}
