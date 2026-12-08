// @jsxRuntime automatic
'use client';

import { useEffect, useRef, useState } from 'react';

const COPIED_MS = 3000;

/** Copies the code as WhatsApp wants it, without the hyphen, and says so for 3 seconds. */
export function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Without clipboard access the code stays on the screen to be typed.
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <button className="btn btn-secondary" type="button" onClick={() => void copy()}>
      {copied ? 'Copiado' : 'Copiar código'}
    </button>
  );
}
