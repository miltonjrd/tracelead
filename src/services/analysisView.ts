// What "Atendimento", "Leituras" and "Opções da ficha" show, with texts and dates already written for the
// store, and what the buttons of the options do, for both servers.
import type { Db } from '../db/client.js';
import { OPTION_KINDS, type Client, type OptionKind, type ReadingOption } from '../db/schema.js';
import { addDays, formatDateBr, fromLocal, isIsoDate, localDate } from '../lib/time.js';
import { BUCKET_LABEL, bandShare, formatSpan } from '../views/conversations.js';
import { ORIGEM_LABEL } from '../views/labels.js';
import type { LojaDto } from './adminView.js';
import { attendanceReport, BUCKETS, type BucketCounts } from './attendance.js';
import { addOption, hideOption, listOptions, renameOption, usageByOption } from './readingNotes.js';
import { FEW_NOTES, readingReport } from './readingReport.js';

const loja = (c: Client): LojaDto => ({ id: c.id, nome: c.name });

// ---- period ----

export interface Period {
  de: string;
  ate: string;
  /** Which shortcut matches the period, if any. */
  atalho: 'ontem' | '7' | '30' | null;
}

export const PERIOD_ERROR = 'A data inicial vem depois da final. Mostrando os últimos 30 dias.';

/** What the address asks of a period screen. */
export interface PeriodQuery {
  atalho?: string;
  de?: string;
  ate?: string;
}

/** Default window: the last 30 days including today. */
export function resolvePeriod(query: PeriodQuery, today: string): { period: Period; error: boolean } {
  const preset = (atalho: Period['atalho'], de: string, ate: string) => ({ period: { de, ate, atalho }, error: false });
  if (query.atalho === 'ontem') return preset('ontem', addDays(today, -1), addDays(today, -1));
  if (query.atalho === '7') return preset('7', addDays(today, -6), today);
  if (query.atalho === '30') return preset('30', addDays(today, -29), today);
  if (isIsoDate(query.de) && isIsoDate(query.ate)) {
    if (query.de <= query.ate) return { period: { de: query.de, ate: query.ate, atalho: null }, error: false };
    return { ...preset('30', addDays(today, -29), today), error: true };
  }
  return preset('30', addDays(today, -29), today);
}

/** The period of the address on the store's calendar, and the instants it covers. */
export function storePeriod(client: Client, query: PeriodQuery, now = Date.now()) {
  const { period, error } = resolvePeriod(query, localDate(now, client.timezone));
  const range = { from: fromLocal(period.de, client.timezone), to: fromLocal(addDays(period.ate, 1), client.timezone) };
  return { period, range, erro: error ? PERIOD_ERROR : null };
}

// ---- attendance ----

export interface BandRow {
  rotulo: string;
  conversas: number;
  parte: string;
}

export interface CrossRow {
  nome: string;
  /** One number per column of `colunasFaixas`. */
  contagens: number[];
}

export interface AttendanceDto {
  loja: LojaDto;
  periodo: Period;
  erro: string | null;
  /** "desligado": the store records nothing. "vazio": no conversation in the period. */
  estado: 'desligado' | 'vazio' | 'dados';
  /** Since when there are messages; null only when "desligado". */
  desde: string | null;
  /** Only in "dados". */
  dados: null | {
    blocos: { rotulo: string; valor: string }[];
    aguardando: string | null;
    faixas: BandRow[];
    noHorario: { titulo: string; faixas: BandRow[] };
    foraDoHorario: { titulo: string; faixas: BandRow[] };
    paradas: { rotulo: string; valor: number }[];
    /** Null when no conversation of the period has a contact. */
    resultado: null | { rotulo: string; vendeu: number; naoComprou: number; aberto: number }[];
    colunasFaixas: string[];
    /** Empty: the screen leaves the table out. Both are shown only beside `resultado`. */
    porOrigem: CrossRow[];
    porCampanha: CrossRow[];
    semContato: string | null;
  };
}

export async function attendanceView(db: Db, client: Client, query: PeriodQuery, now = Date.now()): Promise<AttendanceDto> {
  const { period, range, erro } = storePeriod(client, query, now);
  const head = { loja: loja(client), periodo: period, erro };
  if (client.conversationMode === 'off') return { ...head, estado: 'desligado', desde: null, dados: null };
  const r = await attendanceReport(db, client, range, now);
  const desde = r.since ? `Há mensagens registradas desde ${formatDateBr(localDate(r.since, client.timezone))}.` : 'Ainda não há mensagens registradas.';
  if (r.total + r.waiting === 0) return { ...head, estado: 'vazio', desde, dados: null };
  const bands = (counts: BucketCounts, total: number) => BUCKETS.map((b) => ({ rotulo: BUCKET_LABEL[b], conversas: counts[b], parte: bandShare(counts[b], total) }));
  const cross = (nome: string, c: BucketCounts) => ({ nome, contagens: BUCKETS.map((b) => c[b]) });
  const s = (n: number) => (n > 1 ? 's' : '');
  return {
    ...head,
    estado: 'dados',
    desde,
    dados: {
      blocos: [
        { rotulo: 'Conversas', valor: String(r.total) },
        { rotulo: 'Mediana da primeira resposta', valor: r.medianMs === null ? '—' : formatSpan(r.medianMs) },
        { rotulo: 'Sem resposta', valor: String(r.buckets.sem) },
        { rotulo: 'Conversas com follow-up', valor: String(r.followUp.conversations) },
      ],
      aguardando: r.waiting ? `${r.waiting} conversa${s(r.waiting)} ainda dentro das primeiras 24 h, sem resposta: não entram nas faixas.` : null,
      faixas: bands(r.buckets, r.total),
      noHorario: { titulo: `Começaram no horário comercial (${r.withinHours.total})`, faixas: bands(r.withinHours.buckets, r.withinHours.total) },
      foraDoHorario: { titulo: `Começaram fora do horário (${r.outsideHours.total})`, faixas: bands(r.outsideHours.buckets, r.outsideHours.total) },
      paradas: [
        { rotulo: 'Paradas há mais de 24 h com a última palavra da loja', valor: r.stalled.loja },
        { rotulo: 'Paradas há mais de 24 h com a última palavra do cliente', valor: r.stalled.cliente },
        { rotulo: 'Follow-ups (mensagens da loja 24 h ou mais depois da última do cliente)', valor: r.followUp.messages },
        { rotulo: 'Conversas com pelo menos um follow-up', valor: r.followUp.conversations },
      ],
      resultado:
        r.total - r.withoutContact > 0
          ? BUCKETS.filter((b) => r.buckets[b] > 0).map((b) => ({ rotulo: BUCKET_LABEL[b], vendeu: r.outcome[b].vendeu, naoComprou: r.outcome[b].nao_comprou, aberto: r.outcome[b].aberto }))
          : null,
      colunasFaixas: BUCKETS.map((b) => BUCKET_LABEL[b]),
      porOrigem: Object.entries(r.origin).map(([o, c]) => cross(ORIGEM_LABEL[o as keyof typeof ORIGEM_LABEL], c)),
      porCampanha: Object.entries(r.campaign).sort(([a], [b]) => a.localeCompare(b, 'pt-BR')).map(([name, c]) => cross(name, c)),
      semContato: r.withoutContact
        ? `${r.withoutContact} conversa${s(r.withoutContact)} iniciada${s(r.withoutContact)} pela loja, sem contato: contam nas faixas e ficam fora do resultado e da origem.`
        : null,
    },
  };
}

// ---- readings ----

export interface ReadingsDto {
  loja: LojaDto;
  periodo: Period;
  erro: string | null;
  /** Null when no note was saved in the period. */
  dados: null | {
    poucas: string | null;
    blocos: { rotulo: string; valor: string }[];
    motivos: { nome: string; fichas: number }[];
    objecoes: { nome: string; fichas: number }[];
    /** `pior` marks the row with the most "não fez". The shares are already written. */
    criterios: { id: number; nome: string; pior: boolean; fez: string; parcial: string; naoFez: string; avaliadas: number }[];
    pior: { nome: string; naoFez: number; avaliadas: number } | null;
    qualidade: { rotulo: string; vendeu: number; naoComprou: number; aberto: number }[];
    semContato: string | null;
    porTempo: { rotulo: string; fichas: number; nota: string }[];
  };
}

const pctText = (v: number | null) => (v === null ? '—' : `${Math.round(v)}%`);

export async function readingsView(db: Db, client: Client, query: PeriodQuery, now = Date.now()): Promise<ReadingsDto> {
  const { period, range, erro } = storePeriod(client, query, now);
  const head = { loja: loja(client), periodo: period, erro };
  const r = await readingReport(db, client, range, now);
  if (r.notes === 0) return { ...head, dados: null };
  const counts = (rows: { name: string; count: number }[]) => rows.map((x) => ({ nome: x.name, fichas: x.count }));
  const qualities = [['bom', 'Lead bom'], ['medio', 'Lead médio'], ['ruim', 'Lead ruim'], ['sem', 'Sem avaliação']] as const;
  return {
    ...head,
    dados: {
      poucas: r.few ? `Poucas fichas neste período (${r.notes}, menos de ${FEW_NOTES}): os números abaixo são pistas, não conclusões.` : null,
      blocos: [
        { rotulo: 'Conversas com ficha', valor: String(r.notes) },
        { rotulo: 'Nota média', valor: pctText(r.avgPct) },
        { rotulo: 'Nota média de quem comprou', valor: pctText(r.avgSold) },
        { rotulo: 'Nota média de quem não comprou', valor: pctText(r.avgNotSold) },
      ],
      motivos: counts(r.motivos),
      objecoes: counts(r.objecoes),
      criterios: r.criteria.map((c) => ({
        id: c.id,
        nome: c.name,
        pior: r.worst?.id === c.id,
        fez: bandShare(c.fez, c.rated),
        parcial: bandShare(c.parcial, c.rated),
        naoFez: bandShare(c.naoFez, c.rated),
        avaliadas: c.rated,
      })),
      pior: r.worst ? { nome: r.worst.name, naoFez: r.worst.naoFez, avaliadas: r.worst.rated } : null,
      qualidade: qualities.map(([k, rotulo]) => ({ rotulo, vendeu: r.quality[k].vendeu, naoComprou: r.quality[k].nao_comprou, aberto: r.quality[k].aberto })),
      semContato: r.withoutContact ? `${r.withoutContact} ficha${r.withoutContact > 1 ? 's' : ''} de conversa sem contato: fora desta tabela.` : null,
      porTempo: BUCKETS.map((b) => ({ rotulo: BUCKET_LABEL[b], fichas: r.byBucket[b].notes, nota: pctText(r.byBucket[b].avgPct) })),
    },
  };
}

// ---- options of the reading note ----

const OPTION_TITLE: Record<OptionKind, { titulo: string; dica: string }> = {
  motivo: { titulo: 'Motivos de perda', dica: 'Escolha única na ficha. Não aparece quando a conversa tem venda.' },
  objecao: { titulo: 'Objeções', dica: 'Várias por ficha.' },
  criterio: { titulo: 'Critérios de atendimento', dica: 'São seis e fixos: só dá para renomear. Cada um vale Fez 2, Parcial 1, Não fez 0.' },
};

export interface OptionsDto {
  loja: LojaDto;
  listas: {
    tipo: OptionKind;
    titulo: string;
    dica: string;
    /** The criteria are fixed: no "Adicionar", "Ocultar" or "Mostrar de novo". */
    fixa: boolean;
    /** `confirmar` is the question "Ocultar" asks first; null asks nothing. */
    itens: { id: number; nome: string; oculto: boolean; uso: string; confirmar: string | null }[];
  }[];
}

export async function optionsView(db: Db, client: Client): Promise<OptionsDto> {
  const usage = await usageByOption(db);
  const item = (o: ReadingOption) => {
    const used = usage.get(o.id) ?? 0;
    const notes = `${used} ficha${used > 1 ? 's' : ''}`;
    return {
      id: o.id,
      nome: o.name,
      oculto: o.hidden,
      uso: used ? `Em ${notes}` : 'Sem uso',
      confirmar: used ? `Este item está em ${notes}. Ocultar tira o item das novas fichas; as fichas já feitas continuam com ele.` : null,
    };
  };
  return {
    loja: loja(client),
    listas: await Promise.all(
      OPTION_KINDS.map(async (tipo) => ({
        tipo,
        ...OPTION_TITLE[tipo],
        fixa: tipo === 'criterio',
        itens: (await listOptions(db, tipo, { includeHidden: true })).map(item),
      })),
    ),
  };
}

export const OPTION_MESSAGES = {
  opcaoAdicionada: 'Item adicionado.',
  opcaoRenomeada: 'Item renomeado.',
  opcaoOculta: 'Item oculto. As fichas já feitas continuam com ele.',
  opcaoMostrada: 'Item de volta nas novas fichas.',
} as const;

export type OptionAction = { tipo: 'novo'; kind: unknown; name: unknown } | { tipo: 'renomear'; id: number; name: unknown } | { tipo: 'ocultar' | 'mostrar'; id: number };

/** A button of the options screen. A refusal says why and writes nothing. */
export async function changeOption(db: Db, action: OptionAction): Promise<{ ok: true; chave: keyof typeof OPTION_MESSAGES; mensagem: string } | { ok: false; erro: string }> {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const answer = (r: { ok: true } | { ok: false; error: string }, chave: keyof typeof OPTION_MESSAGES) =>
    r.ok ? { ok: true as const, chave, mensagem: OPTION_MESSAGES[chave] } : { ok: false as const, erro: r.error };
  if (action.tipo === 'novo') {
    const kind = OPTION_KINDS.find((k) => k === action.kind);
    return answer(kind ? await addOption(db, kind, text(action.name)) : { ok: false, error: 'Lista inválida.' }, 'opcaoAdicionada');
  }
  if (action.tipo === 'renomear') return answer(await renameOption(db, action.id, text(action.name)), 'opcaoRenomeada');
  const hide = action.tipo === 'ocultar';
  return answer(await hideOption(db, action.id, hide), hide ? 'opcaoOculta' : 'opcaoMostrada');
}
