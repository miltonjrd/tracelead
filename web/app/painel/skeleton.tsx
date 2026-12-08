// @jsxRuntime automatic
import { TableSkeleton } from '../admin/skeleton.js';

/** Stands where the list of contacts will be: its table, under the filters that stay. */
export function ListSkeleton() {
  return <TableSkeleton columns={4} rows={5} label="Carregando contatos…" />;
}
