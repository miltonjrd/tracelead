import { loadResults, SHORTCUTS } from '../../../../src/services/resultsDto.js';
import { db } from '../../../lib/db.js';
import { requireStore } from '../../../lib/session.js';
import { ResultsView } from './results-view.js';

export const metadata = { title: 'Resultados · TraceLead' };

/** The first reading of the period goes in the HTML, so the screen never paints empty. */
export default async function ResultsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const client = await requireStore();
  const dados = await loadResults(db(), client, await searchParams);
  return (
    <main data-store={client.id}>
      <ResultsView clientId={client.id} inicial={dados} atalhos={SHORTCUTS} />
    </main>
  );
}
