import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { clicks, contacts, exports, sales, type Client } from '../db/schema.js';
import { toCsv } from '../lib/csv.js';
import { DAY_MS, isoDateTime, localDateTime } from '../lib/time.js';

export type ExportTipo = 'lead' | 'venda';

// Google Ads rejects offline conversions for clicks older than 90 days.
const CLICK_MAX_AGE_MS = 90 * DAY_MS;

// R$ 0,01 is what gets typed when there is no price to give: it is not the value of a sale.
const PLACEHOLDER_CENTS = 1;

// The time zone of the Google Ads account the file is imported into.
const ADS_TIMEZONE = 'America/Sao_Paulo';

interface ClickIds {
  gclid: string | null;
  gbraid: string | null;
  wbraid: string | null;
}

interface Candidate extends ClickIds {
  referenciaId: number;
  clickAt: number;
  conversaoEm: number;
  valorCentavos: number | null;
}

type Reader = Pick<Db, 'select'>;

const hasClickId = or(isNotNull(clicks.gclid), isNotNull(clicks.gbraid), isNotNull(clicks.wbraid));

/** One identifier per conversion, the most specific the click has: gclid, then gbraid, then wbraid. */
function pickClickId(c: ClickIds): ClickIds {
  if (c.gclid) return { gclid: c.gclid, gbraid: null, wbraid: null };
  if (c.gbraid) return { gclid: null, gbraid: c.gbraid, wbraid: null };
  return { gclid: null, gbraid: null, wbraid: c.wbraid };
}

function leadCandidates(db: Reader, clientId: number): Candidate[] {
  return db
    .select({
      referenciaId: contacts.id,
      gclid: clicks.gclid,
      gbraid: clicks.gbraid,
      wbraid: clicks.wbraid,
      clickAt: clicks.createdAt,
      firstMessageAt: contacts.firstMessageAt,
    })
    .from(contacts)
    .innerJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(and(eq(contacts.clientId, clientId), isNull(contacts.exportadaEm), hasClickId))
    .all()
    .map((r) => ({
      referenciaId: r.referenciaId,
      ...pickClickId(r),
      clickAt: r.clickAt,
      // Google rejects a conversion timed before its click.
      conversaoEm: Math.max(r.firstMessageAt, r.clickAt + 1000),
      valorCentavos: null,
    }));
}

function saleCandidates(db: Reader, clientId: number): Candidate[] {
  return db
    .select({
      referenciaId: sales.id,
      gclid: clicks.gclid,
      gbraid: clicks.gbraid,
      wbraid: clicks.wbraid,
      clickAt: clicks.createdAt,
      soldAt: sales.soldAt,
      valorCentavos: sales.valorCentavos,
    })
    .from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId))
    .innerJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(and(eq(sales.clientId, clientId), isNull(sales.exportadaEm), ne(sales.valorCentavos, PLACEHOLDER_CENTS), hasClickId))
    .all()
    .map((r) => ({
      referenciaId: r.referenciaId,
      ...pickClickId(r),
      clickAt: r.clickAt,
      conversaoEm: Math.max(r.soldAt, r.clickAt + 1000),
      valorCentavos: r.valorCentavos,
    }));
}

function candidates(db: Reader, clientId: number, tipo: ExportTipo): Candidate[] {
  return tipo === 'lead' ? leadCandidates(db, clientId) : saleCandidates(db, clientId);
}

export function exportStats(db: Db, clientId: number, now = Date.now()) {
  const split = (tipo: ExportTipo) => {
    const all = candidates(db, clientId, tipo);
    const prontos = all.filter((c) => now - c.clickAt <= CLICK_MAX_AGE_MS).length;
    return { prontos, foraDoPrazo: all.length - prontos };
  };
  // Ad contacts whose click has no identifier Google accepts: they stay in the report, not in the file.
  const [semIdentificador] = db
    .select({
      leads: sql<number>`count(distinct ${contacts.id})`,
    })
    .from(contacts)
    .innerJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(
      and(
        eq(contacts.clientId, clientId),
        isNull(clicks.gclid),
        isNull(clicks.gbraid),
        isNull(clicks.wbraid),
        eq(contacts.origem, 'anuncio'),
      ),
    )
    .all();
  // Sales that would go in the file if they had a real value. They stay pending, so a corrected one goes in the next.
  const [semPreco] = db
    .select({ vendas: sql<number>`count(*)` })
    .from(sales)
    .innerJoin(contacts, eq(contacts.id, sales.contactId))
    .innerJoin(clicks, eq(clicks.id, contacts.clickId))
    .where(and(eq(sales.clientId, clientId), isNull(sales.exportadaEm), eq(sales.valorCentavos, PLACEHOLDER_CENTS), hasClickId))
    .all();
  return {
    lead: split('lead'),
    venda: split('venda'),
    anuncioSemIdentificador: semIdentificador?.leads ?? 0,
    vendasSemPreco: semPreco?.vendas ?? 0,
  };
}

export function createExportFile(
  db: Db,
  client: Client,
  tipo: ExportTipo,
  now = Date.now(),
): { arquivo: string; linhas: number } | null {
  return db.transaction((tx) => {
    const rows = candidates(tx, client.id, tipo).filter((c) => now - c.clickAt <= CLICK_MAX_AGE_MS);
    if (!rows.length) return null;

    const stamp = localDateTime(now, client.timezone).replace(' ', '-').replace(/:/g, '');
    const taken = (name: string) =>
      tx
        .select({ id: exports.id })
        .from(exports)
        .where(and(eq(exports.clientId, client.id), eq(exports.arquivo, name)))
        .limit(1)
        .all().length > 0;
    let arquivo = `${tipo}-${stamp}.csv`;
    for (let n = 2; taken(arquivo); n++) arquivo = `${tipo}-${stamp}-${n}.csv`;

    tx.insert(exports)
      .values(
        rows.map((r) => ({
          clientId: client.id,
          tipo,
          referenciaId: r.referenciaId,
          arquivo,
          gclid: r.gclid,
          gbraid: r.gbraid,
          wbraid: r.wbraid,
          conversaoEm: r.conversaoEm,
          valorCentavos: r.valorCentavos,
          exportadoEm: now,
        })),
      )
      .run();
    const ids = rows.map((r) => r.referenciaId);
    if (tipo === 'lead') tx.update(contacts).set({ exportadaEm: now }).where(inArray(contacts.id, ids)).run();
    else tx.update(sales).set({ exportadaEm: now }).where(inArray(sales.id, ids)).run();
    return { arquivo, linhas: rows.length };
  });
}

export async function listExportFiles(db: Db, clientId: number) {
  return db
    .select({
      arquivo: exports.arquivo,
      tipo: exports.tipo,
      linhas: sql<number>`count(*)`,
      valorCentavos: sql<number>`coalesce(sum(${exports.valorCentavos}), 0)`,
      exportadoEm: sql<number>`min(${exports.exportadoEm})`,
      importado: sql<number>`min(case when ${exports.status} = 'importado' then 1 else 0 end)`,
    })
    .from(exports)
    .where(eq(exports.clientId, clientId))
    .groupBy(exports.arquivo, exports.tipo)
    .orderBy(desc(sql`min(${exports.exportadoEm})`));
}

/** CSV for the offline conversion import of Google Ads Data Manager. */
export async function exportFileCsv(
  db: Db,
  client: Client,
  arquivo: string,
  names: { lead: string; venda: string },
): Promise<string | null> {
  const rows = await db
    .select()
    .from(exports)
    .where(and(eq(exports.clientId, client.id), eq(exports.arquivo, arquivo)))
    .orderBy(exports.conversaoEm);
  if (!rows.length) return null;
  const lines: (string | number | null)[][] = [
    [
      'Google Click ID',
      'GBRAID',
      'WBRAID',
      'Conversion Name',
      'Conversion Time',
      'Conversion Value',
      'Conversion Currency',
      'Order ID',
      'Event Source',
    ],
  ];
  for (const r of rows) {
    const venda = r.tipo === 'venda';
    // Files generated before 0,01 was left out still hold those rows.
    if (venda && r.valorCentavos === PLACEHOLDER_CENTS) continue;
    lines.push([
      r.gclid,
      r.gbraid,
      r.wbraid,
      venda ? names.venda : names.lead,
      isoDateTime(r.conversaoEm, ADS_TIMEZONE),
      venda && r.valorCentavos !== null ? (r.valorCentavos / 100).toFixed(2) : '',
      venda ? 'BRL' : '',
      // The sale's (or contact's) own key: AUTOINCREMENT, so it is never handed out again.
      `${r.tipo}-${r.referenciaId}`,
      'other',
    ]);
  }
  return toCsv(lines);
}

export async function markFileImported(db: Db, clientId: number, arquivo: string): Promise<void> {
  await db
    .update(exports)
    .set({ status: 'importado' })
    .where(and(eq(exports.clientId, clientId), eq(exports.arquivo, arquivo)));
}
