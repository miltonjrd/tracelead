// @jsxRuntime automatic

export interface Message {
  kind: 'ok' | 'erro';
  text: string;
}

/** The message of an action, where the screens put it: under the page head. */
export function Flash({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <p className={`flash flash-${message.kind}`} role={message.kind === 'erro' ? 'alert' : 'status'}>
      {message.text}
    </p>
  );
}
