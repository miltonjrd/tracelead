// @jsxRuntime automatic
import { useEffect, useRef } from 'react';

export interface Message {
  kind: 'ok' | 'erro';
  text: string;
}

/** The message of an action, where the screens put it: under the page head. */
export function Flash({ message }: { message: Message | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // Without a reload the screen stays where it was, so a message above it is brought into sight.
  useEffect(() => {
    // A block body: the answer of `scrollIntoView` is no cleanup.
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, [message]);
  if (!message) return null;
  return (
    <p ref={ref} className={`flash flash-${message.kind}`} role={message.kind === 'erro' ? 'alert' : 'status'}>
      {message.text}
    </p>
  );
}
