import { notFound, redirect } from 'next/navigation.js';
import { storesView } from '../../../../src/services/adminView.js';
import { db } from '../../../lib/db.js';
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
  const route = await routeOf(props);
  if (!route) notFound();
  const data = await storesView(db());
  if (!route.todos && data.unica !== null) redirect(`/admin/c/${data.unica}`);
  return <AdminApp usuario={admin.username} inicial={{ route, data }} />;
}
