'use client';
import { useEffect } from 'react';

/** The first readings already put on a screen. */
const shown = new WeakSet<object>();

/**
 * Back and forward draw a screen again from what Next kept of its first visit: filters, period and numbers
 * of then, whatever the address and the database say now. `again` is called when that is the case.
 */
export function useRestored(inicial: object, again: () => void): void {
  useEffect(() => {
    if (shown.has(inicial)) again();
    else shown.add(inicial);
  }, []);
}
