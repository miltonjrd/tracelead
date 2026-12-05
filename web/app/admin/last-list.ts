// The last address of the conversation list of each store, which "← Conversas" goes back to: filters,
// page and drawn sample included.
import { useEffect, useState } from 'react';

const key = (id: number | string) => `tl-conversas-${id}`;

export function keepList(id: number | string, href: string) {
  try {
    window.sessionStorage.setItem(key(id), href);
  } catch {
    // With no storage "← Conversas" goes to the plain list.
  }
}

export function useListHref(id: number): string {
  const base = `/admin/c/${id}/conversas`;
  const [href, setHref] = useState(base);
  useEffect(() => {
    try {
      setHref(window.sessionStorage.getItem(key(id)) ?? base);
    } catch {}
  }, [id, base]);
  return href;
}
