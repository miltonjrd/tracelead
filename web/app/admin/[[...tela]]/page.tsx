import { notFound, redirect } from 'next/navigation.js';
import { storesView, waitingCount } from '../../../../src/services/adminView.js';
import { readScreen } from '../../../lib/admin.js';
import { today } from '../../../lib/connection.js';
import { config, db } from '../../../lib/db.js';
import { requireAdmin } from '../../../lib/session.js';
import { AdminApp } from '../app.js';
import { parseRoute, TITLES, type Route } from '../routes.js';

interface Props {
  params: Promise<{ tela?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function routeOf({ params, searchParams }: Props): Promise<Route | null> {
  const { tela = [] } = await params;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === 'string') search.set(key, value);
  return parseRoute(['/admin', ...tela].join('/'), search);
}

export async function generateMetadata(props: Props) {
  const route = await routeOf(props);
  return { title: `${route ? TITLES[route.tela] : 'Não encontrado'} · TraceLead` };
}

/** The first reading of a screen; from there on the app reads from `/admin/api/`. */
export default async function AdminPage(props: Props) {
  const admin = await requireAdmin();
  const { lojas } = await storesView(db());
  // `/admin` itself is no screen: it opens a store, or the form of the first one.
  if (!(await props.params).tela) {
    const first = lojas.find((l) => l.ativa) ?? lojas[0];
    redirect(first ? `/admin/c/${first.id}` : '/admin/novo');
  }
  const route = await routeOf(props);
  if (!route) notFound();
  const data = await readScreen(route);
  if (data === undefined) notFound();
  return <AdminApp lojas={lojas} usuario={admin.username} hoje={today(config().jobsTimezone)} espera={await waitingCount(db(), undefined, 'id' in route && route.id !== undefined ? Number(route.id) : undefined)} inicial={{ route, data }} />;
}
