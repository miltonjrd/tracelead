import type { Rating } from '../db/schema.js';

/** Fez = 2, Parcial = 1, Não fez = 0; "Não se aplica" leaves the criterion out of the maximum too. */
export function scoreNote(ratings: Rating[]): { points: number; max: number } {
  let points = 0;
  let max = 0;
  for (const r of ratings) {
    if (r === 'na') continue;
    max += 2;
    if (r === 'fez') points += 2;
    else if (r === 'parcial') points += 1;
  }
  return { points, max };
}

/** "7 de 10", or null when no criterion applied. */
export function formatScore(s: { points: number; max: number }): string | null {
  return s.max > 0 ? `${s.points} de ${s.max}` : null;
}
