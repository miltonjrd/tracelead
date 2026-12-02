// What the results screen shows, already formatted: money and dates follow the store, so the browser
// repeats none of it. Counts and totals only, never who or what was said.
import type { Client } from '../db/schema.js';
import type { Db } from '../db/client.js';
import { formatMoney } from '../lib/format.js';
import { addDays, formatDateBr, fromLocal, localDate } from '../lib/time.js';
import { bandShare, BUCKET_LABEL, formatSpan } from '../views/conversations.js';
import { ORIGEM_LABEL } from '../views/labels.js';
import { attendanceReport, BUCKETS, type AttendanceReport } from './attendance.js';
import { resolveResultsPeriod, resultsReport, type Atalho, type PeriodNotice, type ResultsPeriod, type ResultsSeries, type SeriesPoint } from './results.js';
import { countOverdueWaits } from './waits.js';

export const SHORTCUTS: readonly { chave: Atalho; rotulo: string }[] = [
  { chave: 'hoje', rotulo: 'Hoje' },
  { chave: 'ontem', rotulo: 'Ontem' },
  { chave: '7', rotulo: '7 dias' },
  { chave: '30', rotulo: '30 dias' },
  { chave: '90', rotulo: '90 dias' },
];

export interface Cartao {
  rotulo: string;
  valor: string;
}

export interface BreakdownDto {
  nome: string;
  conversas: number;
  vendas: number;
  valor: string;
}

/** The chart as shapes to draw, in the units of its `viewBox`; styled by `.chart*` in public/app.css. */
export interface ChartDto {
  largura: number;
  altura: number;
  rotulo: string;
  linhas: { x1: number; x2: number; y: number; textoX: number; textoY: number; texto: string }[];
  /** `x`, `y`, `largura` and `altura` are the whole slot, which answers the pointer; `d` is the bar. */
  barras: { tipo: 'conversas' | 'vendas'; texto: string; x: number; y: number; largura: number; altura: number; d: string }[];
  eixo: { x: number; y: number; texto: string }[];
}

export interface ResultsDto {
  periodo: { de: string; ate: string; atalho: Atalho | null; aviso: PeriodNotice | null; rotulo: string };
  /** The notice about a period that was not shown as asked. */
  aviso: string | null;
  cartoes: Cartao[];
  /** The reminder about contacts of the period still unmarked. */
  pendentes: string | null;
  /** True for a period with no conversation and no sale: no chart and no breakdown is shown. */
  vazio: boolean;
  grafico: ChartDto;
  tabela: { titulo: string; coluna: string; linhas: { rotulo: string; conversas: number; vendas: number }[] };
  origens: BreakdownDto[];
  campanhas: BreakdownDto[];
  etapas: { nome: string; contatos: number }[];
  /** Null for a store with the conversation analysis off. */
  atendimento: null | {
    /** True with nothing recorded and no overdue wait in the period. */
    vazio: boolean;
    cartoes: Cartao[];
    aguardando: string | null;
    faixas: { rotulo: string; conversas: number; parte: string }[];
  };
}

const W = 420;
const H = 200;
const LEFT = 36;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 26;
const BAR_MAX = 24;
const GAP = 2;

/** A clean top for the y axis: 1, 2, 4, 5 or 10 times a power of ten. */
function niceMax(max: number): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return ([1, 2, 4, 5, 10].map((m) => m * pow).find((c) => c >= max)) ?? 10 * pow;
}

function dm(day: string): string {
  const [, m, d] = day.split('-');
  return `${d}/${m}`;
}

export function pointLabel(p: SeriesPoint): string {
  return p.de === p.ate ? dm(p.de) : `${dm(p.de)} a ${dm(p.ate)}`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Bar with a rounded data end and a square foot on the baseline. */
function bar(x: number, w: number, base: number, h: number): string {
  if (h <= 0) return `M${x} ${base}h${w}z`;
  const r = Math.min(4, w / 2, h);
  return `M${x} ${base}V${base - h + r}Q${x} ${base - h} ${x + r} ${base - h}H${x + w - r}Q${x + w} ${base - h} ${x + w} ${base - h + r}V${base}Z`;
}

export function chartGeometry(series: ResultsSeries): ChartDto {
  const { points } = series;
  const top = niceMax(Math.max(...points.flatMap((p) => [p.conversas, p.vendas])));
  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const base = TOP + plotH;
  const slot = plotW / points.length;
  const w = Math.min(BAR_MAX, (slot * 0.8 - GAP) / 2);
  const y = (v: number) => (v / top) * plotH;
  const ticks = top % 2 === 0 && top > 2 ? [0, top / 2, top] : top === 2 ? [0, 1, 2] : [0, top];
  const labelEvery = Math.ceil(points.length / 8);

  const group = (tipo: 'conversas' | 'vendas', x: number, p: SeriesPoint) => {
    const n = p[tipo];
    const texto = `${pointLabel(p)}: ${tipo === 'conversas' ? count(n, 'conversa', 'conversas') : count(n, 'venda', 'vendas')}`;
    return { tipo, texto, x, y: TOP, largura: w, altura: plotH, d: bar(x, w, base, y(n)) };
  };

  return {
    largura: W,
    altura: H,
    rotulo: `Conversas e vendas por ${series.granularity === 'dia' ? 'dia' : 'semana'}`,
    linhas: ticks.map((t) => ({ x1: LEFT, x2: W - RIGHT, y: base - y(t), textoX: LEFT - 6, textoY: base - y(t) + 4, texto: String(t) })),
    barras: points.flatMap((p, i) => {
      const x0 = LEFT + i * slot + (slot - (2 * w + GAP)) / 2;
      return [group('conversas', x0, p), group('vendas', x0 + w + GAP, p)];
    }),
    eixo: points.flatMap((p, i) => (i % labelEvery === 0 ? [{ x: LEFT + i * slot + slot / 2, y: H - 8, texto: dm(p.de) }] : [])),
  };
}

function periodNotice(period: ResultsPeriod): string | null {
  if (period.notice === 'invertido') return 'A data inicial vem depois da final. Mostrando os últimos 7 dias.';
  if (period.notice === 'limite') return `O período máximo é de 366 dias. Mostrando os 366 dias até ${formatDateBr(period.ate)}.`;
  return null;
}

function attendanceDto(r: AttendanceReport, overdue: number | null): NonNullable<ResultsDto['atendimento']> {
  const cartao = (rotulo: string, valor: string) => ({ rotulo, valor });
  return {
    // A wait of an older chat can fall due in a period with no new conversation: the cards still show it.
    vazio: r.total + r.waiting === 0 && !overdue,
    cartoes: [
      cartao('Conversas atendidas', String(r.total - r.buckets.sem)),
      cartao('Mediana da primeira resposta', r.medianMs === null ? '—' : formatSpan(r.medianMs)),
      cartao('Sem resposta', String(r.buckets.sem)),
      cartao('Conversas com follow-up', String(r.followUp.conversations)),
      ...(overdue === null ? [] : [cartao('Esperas acima do prazo', String(overdue))]),
    ],
    aguardando: r.waiting ? `${r.waiting} conversa(s) ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas.` : null,
    faixas: BUCKETS.map((b) => ({ rotulo: BUCKET_LABEL[b], conversas: r.buckets[b], parte: bandShare(r.buckets[b], r.total) })),
  };
}

/** The screen for the period an address asks for; every query is cut by `client.id`. */
export async function loadResults(db: Db, client: Client, query: Record<string, unknown>, now = Date.now()): Promise<ResultsDto> {
  // A parameter repeated in the address arrives as a list, which is no date and no shortcut.
  const asked = Object.fromEntries(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === 'string'));
  const period = resolveResultsPeriod(asked, localDate(now, client.timezone));
  const report = await resultsReport(db, client, period);
  const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
  // Attendance only for stores that record conversations; with the analysis off there is nothing to show.
  const attendance = client.conversationMode === 'off' ? null : await attendanceReport(db, client, range, now);
  const overdue = await countOverdueWaits(db, client, range, now);

  const money = (cents: number | null) => (cents === null ? '—' : formatMoney(cents, client.currency));
  const share = report.taxaConversao;
  const breakdown = (nome: string, r: { conversas: number; vendas: number; valorCentavos: number }) => ({
    nome,
    conversas: r.conversas,
    vendas: r.vendas,
    valor: money(r.valorCentavos),
  });
  const daily = report.series.granularity === 'dia';
  return {
    periodo: {
      de: period.de,
      ate: period.ate,
      atalho: period.atalho,
      aviso: period.notice,
      rotulo: `De ${formatDateBr(period.de)} a ${formatDateBr(period.ate)}.`,
    },
    aviso: periodNotice(period),
    cartoes: [
      { rotulo: 'Conversas', valor: String(report.conversas) },
      { rotulo: 'Vendas', valor: String(report.vendas) },
      { rotulo: 'Valor vendido', valor: money(report.valorCentavos) },
      { rotulo: 'Ticket médio', valor: money(report.ticketMedioCentavos) },
      { rotulo: 'Maior venda', valor: money(report.maiorVendaCentavos) },
      { rotulo: 'Taxa de conversão', valor: share === null ? '—' : `${(share * 100).toFixed(1).replace('.', ',')}%` },
      { rotulo: 'Não comprou', valor: String(report.naoComprou) },
    ],
    pendentes: report.pendentes
      ? `${report.pendentes} contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa.`
      : null,
    vazio: report.conversas === 0 && report.vendas === 0,
    grafico: chartGeometry(report.series),
    tabela: {
      titulo: daily ? 'Por dia' : 'Por semana',
      coluna: daily ? 'Dia' : 'Semana',
      linhas: report.series.points.map((p) => ({ rotulo: pointLabel(p), conversas: p.conversas, vendas: p.vendas })),
    },
    origens: report.origens.map((o) => breakdown(ORIGEM_LABEL[o.origem], o)),
    campanhas: report.campanhas.map((c) => breakdown(c.name, c)),
    etapas: report.etapas.map((e) => ({ nome: e.name, contatos: e.contatos })),
    atendimento: attendance ? attendanceDto(attendance, overdue) : null,
  };
}
