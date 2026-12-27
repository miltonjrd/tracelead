'use client';

let leaving = false;
let loadingLogin = false;

// Next also loads the login on its own, when a reading of a screen is redirected there. Whoever comes
// second would abort the first load, so it is the one refused. Browsers without `navigation` do not.
(globalThis as { navigation?: EventTarget }).navigation?.addEventListener('navigate', (event) => {
  const { destination } = event as Event & { destination: { url: string; sameDocument: boolean } };
  if (destination.sameDocument || new URL(destination.url).pathname !== '/login') return;
  if (loadingLogin) event.preventDefault();
  leaving = loadingLogin = true;
});

/** A session that is gone takes the whole screen to the login, once: a second navigation would abort the first. */
export function toLogin(): void {
  if (!leaving) window.location.assign('/login');
  leaving = true;
}

export const isLeaving = () => leaving;
