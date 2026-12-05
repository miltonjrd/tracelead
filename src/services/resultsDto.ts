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

/** The numbers of the chart, one point per day or week, with the texts already written. */
export interface ChartDto {
  rotulo: string;
  pontos: { eixo: string; rotulo: string; conversas: Barra; vendas: Barra }[];
}

export interface Barra {
  valor: number;
  texto: string;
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

function dm(day: string): string {
  const [, m, d] = day.split('-');
  return `${d}/${m}`;
}

export function pointLabel(p: SeriesPoint): string {
  return p.de === p.ate ? dm(p.de) : `${dm(p.de)} a ${dm(p.ate)}`;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function chartData({ granularity, points }: ResultsSeries): ChartDto {
  return {
    rotulo: `Conversas e vendas por ${granularity === 'dia' ? 'dia' : 'semana'}`,
    pontos: points.map((p) => {
      const rotulo = pointLabel(p);
      return {
        eixo: dm(p.de),
        rotulo,
        conversas: { valor: p.conversas, texto: `${rotulo}: ${count(p.conversas, 'conversa', 'conversas')}` },
        vendas: { valor: p.vendas, texto: `${rotulo}: ${count(p.vendas, 'venda', 'vendas')}` },
      };
    }),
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
    grafico: chartData(report.series),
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
