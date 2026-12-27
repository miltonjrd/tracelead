// @jsxRuntime automatic
'use client';
import type { StoresDto } from '../../../src/services/adminView.js';
import { Select } from '../../lib/select.js';

const NEW = 'novo';

interface Props {
  lojas: StoresDto['lojas'];
  /** The open store; empty on a screen of no store. */
  value: string;
  go: (href: string) => void;
  /** The screen of a store to open in the one chosen, as what comes after its id. */
  path: string;
}

/** The store the admin is managing, under the logo; creating one is its last choice. */
export function StorePicker({ lojas, value, go, path }: Props) {
  const options = [
    ...(value ? [] : [{ value: '', label: 'Selecionar cliente', disabled: true }]),
    ...lojas.map((l) => ({ value: String(l.id), label: l.ativa ? l.nome : `${l.nome} (desativado)` })),
    { value: NEW, label: '+ Novo cliente' },
  ];
  return <Select name="cliente" aria-label="Cliente" className="my-2 w-full" options={options} value={value} onChange={(id) => go(id === NEW ? '/admin/novo' : `/admin/c/${id}${path}`)} />;
}
