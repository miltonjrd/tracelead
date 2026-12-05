import type { Bucket } from '../services/attendance.js';

export const BUCKET_LABEL: Record<Bucket, string> = {
  ate5: 'Até 5 min',
  ate30: '5 a 30 min',
  ate2h: '30 min a 2 h',
  mais2h: 'Mais de 2 h',
  sem: 'Sem resposta',
};

/** "21 min", "1 h 05 min", "2 d 3 h": a time span for people, not for the database. */
export function formatSpan(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'menos de 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, '0')} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Share of the conversations in a band, whole percent. */
export const bandShare = (n: number, total: number) => (total ? `${Math.round((n / total) * 100)}%` : '—');
