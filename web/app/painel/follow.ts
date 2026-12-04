'use client';
import { useRouter } from 'next/navigation.js';
import type { MouseEvent } from 'react';

/**
 * A plain click on a link between store screens changes screen without loading the page again. The link
 * stays an `<a>`, which works without script and for a click that asks for another tab or window. A link to
 * the screen already open is left to the browser: Next would keep the reading on it instead of reading again.
 */
export function useFollow() {
  const router = useRouter();
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = e.currentTarget.getAttribute('href')!;
    if (new URL(href, window.location.href).pathname === window.location.pathname) return;
    e.preventDefault();
    router.push(href);
  };
}
