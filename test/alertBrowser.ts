/** A fake browser for the alert core of the Next screens: storage, lock, notification and sound. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

/** What the tabs of one browser share, plus its permission and its sound policy. */
export function browser(opts: { permission?: 'default' | 'granted' | 'denied'; answerPermission?: 'granted' | 'denied' | 'default'; noNotification?: boolean; soundBlocked?: boolean } = {}) {
  const store = new Map<string, string>();
  const shown: { title: string; options: { body: string; silent: boolean } }[] = [];
  const sounds: number[] = [];
  const asked: number[] = [];
  const sound = { blocked: opts.soundBlocked ?? false, userTouched: false };
  const Notification = {
    permission: opts.permission ?? 'default',
    requestPermission: async () => {
      asked.push(1);
      Notification.permission = opts.answerPermission ?? 'granted';
      return Notification.permission;
    },
  };
  let held = false;
  const marksOutsideLock: string[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  /** One AudioContext per tab; each play of the two-note chime counts once. */
  class AudioContext {
    state = sound.blocked ? 'suspended' : 'running';
    currentTime = 0;
    destination = {};
    private notes = 0;
    async resume() {
      if (!sound.blocked || sound.userTouched) this.state = 'running';
    }
    createOscillator() {
      return {
        frequency: { value: 0 },
        connect() {},
        stop() {},
        start: () => {
          if (this.notes++ % 2 === 0) sounds.push(1);
        },
      };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
  }
  const env = {
    storage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (k === 'tl-avisadas' && !held) marksOutsideLock.push(v);
        store.set(k, v);
      },
    },
    // Like the Web Locks API: one holder at a time, in order of request.
    locks: {
      request: (_name: string, fn: () => unknown) => {
        const run = queue.then(async () => {
          await settle();
          held = true;
          try {
            return fn();
          } finally {
            held = false;
          }
        });
        queue = run.catch(() => {});
        return run;
      },
    },
    Notification: opts.noNotification ? undefined : Notification,
    serviceWorker: { ready: Promise.resolve({ showNotification: async (title: string, options: { body: string; silent: boolean }) => void shown.push({ title, options: { ...options } }) }) },
    AudioContext,
    focus: () => {},
  };
  return { env, store, shown, sounds, asked, sound, marksOutsideLock };
}
