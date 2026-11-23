import { localDate, localTime } from './time.js';

export interface DayHours {
  start: string;
  end: string;
}

/** Seven days, index 0 = domingo; null = fechado. */
export type BusinessHours = (DayHours | null)[];

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function defaultHours(): BusinessHours {
  const open = { start: '08:00', end: '18:00' };
  return [null, open, open, open, open, open, open].map((d) => (d ? { ...d } : null));
}

const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Accepts the stored JSON text or an already-parsed value; says what is wrong instead of guessing. */
export function parseHours(input: unknown): BusinessHours | Error {
  let value = input;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch {
      return new Error('Horário comercial inválido');
    }
  }
  if (!Array.isArray(value) || value.length !== 7) return new Error('Horário comercial precisa dos sete dias da semana');
  const out: BusinessHours = [];
  for (const [i, day] of value.entries()) {
    if (day === null) {
      out.push(null);
      continue;
    }
    const start = (day as DayHours | undefined)?.start;
    const end = (day as DayHours | undefined)?.end;
    if (typeof start !== 'string' || typeof end !== 'string' || !HHMM.test(start) || !HHMM.test(end)) {
      return new Error('Use horários no formato HH:MM, de 00:00 a 23:59');
    }
    if (minutes(start) >= minutes(end)) return new Error('O início precisa ser antes do fim');
    out.push({ start, end });
  }
  return out;
}

/** The store's hours from the stored column: null or unreadable text means the default. */
export function hoursFromColumn(stored: string | null): BusinessHours {
  if (!stored) return defaultHours();
  const parsed = parseHours(stored);
  return parsed instanceof Error ? defaultHours() : parsed;
}

/** Inside from the start minute up to, not including, the end minute, on the store's local clock. */
export function isWithinHours(ts: number, tz: string, hours: BusinessHours): boolean {
  const day = hours[new Date(`${localDate(ts, tz)}T00:00:00Z`).getUTCDay()];
  if (!day) return false;
  const now = minutes(localTime(ts, tz));
  return now >= minutes(day.start) && now < minutes(day.end);
}
