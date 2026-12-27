// @jsxRuntime automatic
'use client';
import { CheckIcon, ChevronDownIcon } from '@radix-ui/react-icons';
import * as Radix from '@radix-ui/react-select';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

interface Props {
  name: string;
  options: SelectOption[];
  id?: string;
  /** Given, the caller keeps the value; otherwise the field keeps it, starting from `defaultValue`. */
  value?: string | number;
  defaultValue?: string | number;
  /** `field` is the input that goes in the form, already with the new value. */
  onChange?: (value: string, field: HTMLInputElement) => void;
  disabled?: boolean;
  'aria-label'?: string;
  className?: string;
  /** The lower field of a table line. */
  compact?: boolean;
}

/** Radix takes no item with an empty value, which is how these forms say "any" or "none". */
const EMPTY = '__vazio__';

let found: string | undefined;
/**
 * The policy allows a <style> only with the request's nonce. Radix adds some when a list opens: its
 * viewport takes the nonce as a prop, and its scroll lock reads it from this global.
 */
function nonce(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  found ??= document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce || undefined;
  if (found) (globalThis as { __webpack_nonce__?: string }).__webpack_nonce__ = found;
  return found;
}

/**
 * The list of options of the app, in place of `<select>`. What a form sends is the hidden input: Radix's
 * own hidden `<select>` is left out, because it carries a `style` attribute that the policy refuses.
 */
export function Select({ name, options, id, value, defaultValue = '', onChange, disabled, className = '', compact, 'aria-label': label }: Props) {
  const [own, setOwn] = useState(String(defaultValue));
  const [seen, setSeen] = useState(String(defaultValue));
  // A new default, as after "Limpar" or "back", replaces what the field had.
  if (seen !== String(defaultValue)) {
    setSeen(String(defaultValue));
    setOwn(String(defaultValue));
  }
  const current = value === undefined ? own : String(value);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  /** A modal dialog covers the rest of the page: its list has to open inside it. */
  const [dialog, setDialog] = useState<HTMLElement | null>(null);

  function change(next: string) {
    const real = next === EMPTY ? '' : next;
    flushSync(() => setOwn(real));
    onChange?.(real, field.current!);
  }

  return (
    <>
      <Radix.unstable_Provider
        value={current || EMPTY}
        onValueChange={change}
        disabled={disabled}
        onOpenChange={(open) => {
          if (!open) return;
          nonce();
          setDialog(trigger.current!.closest('dialog'));
        }}
      >
        <Radix.Trigger
          ref={trigger}
          id={id}
          aria-label={label}
          data-select={name}
          data-value={current}
          className={`inline-flex ${compact ? 'min-h-9' : 'min-h-11'} max-w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-solid border-(--control-border) bg-(--surface) px-3 text-left text-(--text) [font:inherit] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
        >
          <span className="truncate">{options.find((o) => String(o.value) === current)?.label}</span>
          <ChevronDownIcon className="shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none [[data-state=open]_&]:rotate-180" aria-hidden />
        </Radix.Trigger>
        <Radix.Portal container={dialog ?? undefined}>
          <Radix.Content position="popper" sideOffset={4} className="z-30 min-w-(--radix-select-trigger-width) overflow-hidden rounded-xl border border-solid border-(--border) bg-white text-(--text) shadow-lg">
            <Radix.Viewport nonce={nonce()} className="max-h-[min(20rem,var(--radix-select-content-available-height))] p-1.5">
              {options.map((o) => (
                <Radix.Item
                  key={o.value}
                  value={String(o.value) || EMPTY}
                  disabled={o.disabled}
                  data-option={o.value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 outline-none select-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-(--surface-2)"
                >
                  <Radix.ItemText>{o.label}</Radix.ItemText>
                  <Radix.ItemIndicator>
                    <CheckIcon aria-hidden />
                  </Radix.ItemIndicator>
                </Radix.Item>
              ))}
            </Radix.Viewport>
          </Radix.Content>
        </Radix.Portal>
      </Radix.unstable_Provider>
      <input ref={field} type="hidden" name={name} value={current} />
    </>
  );
}
