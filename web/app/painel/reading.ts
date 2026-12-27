'use client';
import { useRef, useState } from 'react';
import useSWR, { useSWRConfig, type SWRConfiguration } from 'swr';
import { toLogin } from './login-redirect.js';

export const RETRY_MS = 5_000;

/** A reading of the panel's api. Without a session it goes to the login and never answers. */
export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  if (res.status === 401) {
    toLogin();
    return new Promise<T>(() => {});
  }
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

/** SWR waits longer after each failure; the screens ask again at a steady pace. */
export const retryEvery =
  (ms: number): NonNullable<SWRConfiguration['onErrorRetry']> =>
  (_error, _key, _config, revalidate, opts) =>
    void setTimeout(() => void revalidate(opts), ms);

/** The lists and numbers kept from earlier readings. A write on the panel makes all of them old. */
const KEPT = /^\/painel\/api\/(contatos|resultados)(\?|$)/;

export function useForgetKept(): () => void {
  const { mutate } = useSWRConfig();
  return () => void mutate((key) => typeof key === 'string' && KEPT.test(key), undefined, { revalidate: false });
}

/** `again` is true for the fresh answer that comes after a kept one was already given. */
export type Arrive<T> = (data: T, again: boolean) => void;

/**
 * A reading made because something was tapped, kept by its address. An address read before answers at
 * once with what was kept, and then again with what the server says now. Only the last one asked
 * arrives; one that fails is asked again, without a word, until another is asked or the screen is left.
 */
export function useLastAsked<T>(): (url: string, arrive: Arrive<T>) => void {
  const { cache, mutate } = useSWRConfig();
  const [url, setUrl] = useState<string | null>(null);
  // Refs, because what asks may be a listener registered on the first drawing.
  const last = useRef<{ url: string; given: boolean; give: (data: T) => void } | null>(null);
  const subscribed = useRef<string | null>(null);

  useSWR(url, getJson<T>, {
    onSuccess: (data, key) => void (last.current?.url === key && last.current.give(data)),
    onErrorRetry: retryEvery(RETRY_MS),
    dedupingInterval: 0,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  return (next, arrive) => {
    const mine = {
      url: next,
      given: false,
      give(data: T) {
        arrive(data, mine.given);
        mine.given = true;
      },
    };
    last.current = mine;
    const kept = cache.get(next)?.data as T | undefined;
    // After the caller has finished: `arrive` may draw the screen at once.
    if (kept !== undefined) queueMicrotask(() => void (last.current === mine && !mine.given && mine.give(kept)));
    // The same address again does not change the key, so it is asked by hand.
    if (subscribed.current === next) void mutate(next);
    else {
      subscribed.current = next;
      setUrl(next);
    }
  };
}
