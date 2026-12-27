import type { Client, FunnelStage, Origem } from '../db/schema.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { addDays, DAY_MS, formatDateBr, localDate, localTime } from '../lib/time.js';
import { ORIGEM_LABEL } from '../views/labels.js';
import { OPEN_WINDOW_MS, PAGE_SIZE, type PanelRow, type SortDir, type SortField } from './panel.js';

/** What `listPanel` returns: the lists, the filters in force and the page. */
export type PanelData = {
  pendentes: PanelRow[];
  resolvidos: PanelRow[];
  total: number;
  page: number;
  pages: number;
  size: number;
  sort?: { ordem: SortField; dir: SortDir };
  q: string;
  origem: Origem | '';
  etapa: string;
  stages: FunnelStage[];
  de: string;
  ate: string;
};

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "Hoje, às 14:30", "Ontem, às …", "Anteontem, às …", then "Dia 12 de março, às …". */
export function when(ts: number, client: Client, now: number): string {
  const day = localDate(ts, client.timezone);
  const today = localDate(now, client.timezone);
  const time = localTime(ts, client.timezone);
  if (day === today) return `Hoje, às ${time}`;
  if (day === addDays(today, -1)) return `Ontem, às ${time}`;
  if (day === addDays(today, -2)) return `Anteontem, às ${time}`;
  const [, m, d] = day.split('-');
  return `Dia ${Number(d)} de ${MESES[Number(m) - 1]}, às ${time}`;
}

/** Open contacts leave the list after OPEN_WINDOW_MS; say so before a forgotten one is lost. */
export function expiry(lastMessageAt: number, now: number): string | null {
  const left = lastMessageAt + OPEN_WINDOW_MS - now;
  // Already past the window: it only shows up under a date filter, where the warning would be a lie.
  if (left <= 0 || left > 2 * DAY_MS) return null;
  return left < DAY_MS ? 'Sai da lista hoje' : `Sai da lista em ${Math.ceil(left / DAY_MS)} dias`;
}

/** The sales among the marked rows: how many and how much; null when there is none. */
export function dayTotal(resolvidos: PanelRow[], client: Client, periodo = false): { texto: string; centavos: number; valor: string } | null {
  const sold = resolvidos.filter((r) => r.contact.status === 'vendeu' && r.lastSale);
  if (!sold.length) return null;
  const centavos = sold.reduce((sum, r) => sum + r.lastSale!.valorCentavos, 0);
  return {
    texto: `Total do ${periodo ? 'período' : 'dia'} · ${sold.length} ${sold.length === 1 ? 'venda' : 'vendas'}`,
    centavos,
    valor: formatMoney(centavos, client.currency),
  };
}

/** "de 01/11/2026 a 05/11/2026", or an open end when only one of the dates is set. */
export function periodLabel(data: Pick<PanelData, 'de' | 'ate'>): string {
  if (data.de && data.ate) return data.de === data.ate ? `de ${formatDateBr(data.de)}` : `de ${formatDateBr(data.de)} a ${formatDateBr(data.ate)}`;
  if (data.de) return `a partir de ${formatDateBr(data.de)}`;
  if (data.ate) return `até ${formatDateBr(data.ate)}`;
  return '';
}

export function listHref(data: Pick<PanelData, 'q' | 'origem' | 'etapa' | 'de' | 'ate' | 'size' | 'sort'>, page: number): string {
  const params = new URLSearchParams();
  if (data.q) params.set('q', data.q);
  if (data.origem) params.set('origem', data.origem);
  if (data.etapa) params.set('etapa', data.etapa);
  if (data.de) params.set('de', data.de);
  if (data.ate) params.set('ate', data.ate);
  if (data.sort) {
    params.set('ordem', data.sort.ordem);
    params.set('dir', data.sort.dir);
  }
  if (page > 1) params.set('pagina', String(page));
  if (data.size !== PAGE_SIZE) params.set('por', String(data.size));
  const qs = params.toString();
  return `/painel${qs ? `?${qs}` : ''}`;
}

export interface Shortcut {
  label: string;
  de: string;
  ate: string;
}

/** Ready-made periods, so seeing an earlier day is one tap and not two date pickers. */
export function periodShortcuts(today: string): Shortcut[] {
  return [
    { label: 'Hoje', de: '', ate: '' },
    { label: 'Ontem', de: addDays(today, -1), ate: addDays(today, -1) },
    { label: '7 dias', de: addDays(today, -6), ate: today },
    { label: '30 dias', de: addDays(today, -29), ate: today },
  ];
}

export interface RowDto {
  id: number;
  titulo: string;
  /** The formatted phone, shown under the name; null when the phone is already the title. */
  telefone: string | null;
  linkWhatsApp: string;
  origem: { valor: string; rotulo: string; editavel: boolean };
  etapaId: number | null;
  /** "Hoje, às 22:02 · última: hoje, às 22:07" */
  quando: string;
  /** "Sai da lista em 3 dias", when the contact is about to leave the list. */
  saiDaLista: string | null;
  estado: 'aberto' | 'vendeu' | 'nao_comprou';
  /** "R$ 150,00" for a sold contact. */
  venda: string | null;
}

export interface PanelDto {
  /** The instant of the reading: the base of the "since" of the new-contact count. */
  agora: number;
  pendentes: RowDto[];
  marcados: RowDto[];
  totalPendentes: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  /** "Total do dia · 1 venda", the sum in cents and the sum as text. */
  totalMarcados: { texto: string; centavos: number; valor: string } | null;
  /** "Marcados hoje", or "Marcados" under a period. */
  tituloMarcados: string;
  filtros: { q: string; origem: string; etapa: string; de: string; ate: string };
  etapas: { id: number; nome: string }[];
  /** The column the store chose to order by; absent in the usual order. */
  sort?: PanelData['sort'];
  periodo: boolean;
  /** "de 01/11/2026 a 05/11/2026", empty without a period. */
  periodoRotulo: string;
  atalhos: Shortcut[];
  semContatoAinda: boolean;
}

function toRowDto(row: PanelRow, client: Client, now: number): RowDto {
  const { contact: c, lastSale } = row;
  const arrived = `${when(c.firstMessageAt, client, now)}${c.lastMessageAt - c.firstMessageAt > 60_000 ? ` · última: ${when(c.lastMessageAt, client, now).toLowerCase()}` : ''}`;
  return {
    id: c.id,
    titulo: c.name ?? formatPhone(c.phone),
    telefone: c.name ? formatPhone(c.phone) : null,
    linkWhatsApp: `https://wa.me/${c.phone.slice(1)}`,
    // Only a contact without a tracked click can have its origin changed by the store.
    origem: { valor: c.origem, rotulo: ORIGEM_LABEL[c.origem], editavel: !c.clickId },
    etapaId: c.stageId,
    quando: arrived,
    saiDaLista: c.status === 'aberto' ? expiry(Math.max(c.lastMessageAt, c.statusAt), now) : null,
    estado: c.status,
    venda: c.status === 'vendeu' && lastSale ? formatMoney(lastSale.valorCentavos, client.currency) : null,
  };
}

/** The list as the store reads it: texts already written, in the store's time zone. */
export function toPanelDto(data: PanelData, client: Client, now: number, opts: { hasContacts?: boolean } = {}): PanelDto {
  const periodo = !!(data.de || data.ate);
  return {
    agora: now,
    pendentes: data.pendentes.map((r) => toRowDto(r, client, now)),
    marcados: data.resolvidos.map((r) => toRowDto(r, client, now)),
    totalPendentes: data.total,
    pagina: data.page,
    paginas: data.pages,
    porPagina: data.size,
    totalMarcados: dayTotal(data.resolvidos, client, periodo),
    tituloMarcados: periodo ? 'Marcados' : 'Marcados hoje',
    filtros: { q: data.q, origem: data.origem, etapa: data.etapa, de: data.de, ate: data.ate },
    etapas: data.stages.map((st) => ({ id: st.id, nome: st.name })),
    ...(data.sort ? { sort: data.sort } : {}),
    periodo,
    periodoRotulo: periodLabel(data),
    atalhos: periodShortcuts(localDate(now, client.timezone)),
    semContatoAinda: !(opts.hasContacts ?? true),
  };
}

export type PanelAction = 'venda' | 'nao-comprou' | 'reabrir' | 'origem';

/** The sentence the store reads after an action; only a sale carries data (its value). */
export function actionMessage(acao: 'venda', resultado: { centavos: number; currency?: string }): string;
export function actionMessage(acao: Exclude<PanelAction, 'venda'>, resultado?: unknown): string;
export function actionMessage(acao: PanelAction, resultado?: unknown): string {
  switch (acao) {
    case 'venda':
      const sale = resultado as { centavos: number; currency?: string };
      return `Venda de ${formatMoney(sale.centavos, sale.currency)} registrada.`;
    case 'nao-comprou':
      return 'Contato marcado como não comprou.';
    case 'reabrir':
      return 'Contato voltou para "Contatos".';
    case 'origem':
      return 'Origem atualizada.';
  }
}
