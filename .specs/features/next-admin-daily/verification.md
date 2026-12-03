# next-admin-daily verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at c01da80 (HEAD 3062430 only records the proofs)
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `captures/lojas-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C2 | `captures/lojas-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C3 | `captures/novo-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C4 | `captures/novo-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C5 | `captures/criado-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C6 | `captures/criado-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C7 | `captures/relatorio-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C8 | `captures/relatorio-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C9 | `captures/contatos-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C10 | `captures/contatos-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C11 | `captures/vendas-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C12 | `captures/vendas-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C13 | `captures/sem-resposta-desktop.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C14 | `captures/sem-resposta-mobile.running.png` (no automated test) | not judged here - browser proof, judged in screens.md |
| C15 | `adminReport.test.ts` `NAD-01 AC15: o menu do relatório...`; `adminWaiting.test.ts` and `adminStores.test.ts` `NAD-01 AC15:` | yes |
| C16 | `adminAccess.test.ts` `NAD-01 AC16:` (3); `adminApi.test.ts` `NAD-01 AC16: cada rota recusa...` | yes |
| C17 | `adminStores.test.ts`, `adminApi.test.ts`, `adminContacts.test.ts`, `adminSales.test.ts`, `adminReport.test.ts` `NAD-01 AC17:` | yes |
| C18 | `adminStores.test.ts` `NAD-01 AC18:` | yes |
| C19 | `adminView.test.ts` `NAD-01 AC19:` (8) | no - values are held, but the "no repeated rule" scan reads only `web/app/admin` and only looks for query syntax |
| C20 | `adminReport.test.ts` `NAD-02 AC1:`; `adminNavigation.test.ts` `NAD-02 AC1 AC4:` | yes |
| C21 | `adminReport.test.ts` `NAD-02 AC2 AC4:` | yes |
| C22 | `adminContacts.test.ts` `NAD-02 AC3:` | yes |
| C23 | `adminNavigation.test.ts`, `adminNewStore.test.ts` `NAD-02 AC1 AC4:`; `adminReport.test.ts` `NAD-02 AC2 AC4:` | yes |
| C24 | `adminContacts.test.ts` `NAD-02 AC5:`; `adminReport.test.ts` `NAD-02 AC5 AC7:` | yes |
| C25 | `adminStores.test.ts` `NAD-02 AC5 AC6:`; `adminNavigation.test.ts` `NAD-02 AC6 AC7:` | yes |
| C26 | `adminReport.test.ts` `NAD-02 AC5 AC7:` | yes |
| C27 | `adminContacts.test.ts` `NAD-02 AC8:` | yes |
| C28 | `adminContacts.test.ts` `ENC-01 AC05 AC06 NAD-02 AC9:` | yes |
| C29 | `adminSales.test.ts` `NAD-02 AC10:` | yes |
| C30 | `adminSales.test.ts`, `adminActions.test.ts`, `adminApi.test.ts` `NAD-02 AC11:` | no - only wrong shapes are tried; a well-shaped impossible date or time is saved |
| C31 | `adminSales.test.ts` `NAD-02 AC12:` | yes |
| C32 | `adminStores.test.ts`, `adminApi.test.ts` `NAD-02 AC13:` | yes |
| C33 | `adminStores.test.ts`, `adminApi.test.ts` `NAD-02 AC14:` | yes |
| C34 | `adminNewStore.test.ts` `NAD-02 AC15:` (2); `adminApi.test.ts` `NAD-02 AC15:` | yes |
| C35 | `adminNewStore.test.ts`, `adminApi.test.ts`, `adminActions.test.ts` `NAD-02 AC16:` | yes |
| C36 | `adminStores.test.ts` `NAD-02 AC17:`; `adminContacts.test.ts` `NAD-02 AC17:`; `adminSales.test.ts` `NAD-02 AC17 AC18:` | yes |
| C37 | `adminStores.test.ts`, `adminContacts.test.ts` `NAD-02 AC18:`; `adminNewStore.test.ts`, `adminSales.test.ts` `NAD-02 AC17 AC18:` | no - "Excluir" and "Ignorar contato" are never tapped twice |
| C38 | `NAD-02 AC19:` in `adminStores`, `adminNewStore`, `adminReport`, `adminContacts`, `adminSales`, `adminNavigation` tests | yes |
| C39 | `adminReport.test.ts`, `adminWaiting.test.ts` `NAD-02 AC20:` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| C30: an impossible date or time is accepted and written, instead of "Data ou hora inválida." | `src/services/adminActions.ts:73` checks only the shape. Throwaway at HEAD: `saveSale` accepted `25:99` (stored 2026-12-01T05:39Z for 2026-11-30), `24:00` and `2026-02-30` (stored 2026-03-02). Inherited from the removed Fastify route; the browser's date and time inputs do not produce these, so only a direct API call reaches it | refuse hours above 23, minutes above 59 and dates that do not round-trip; add the three values to `adminActions.test.ts` `NAD-02 AC11:` || 21e17f5: `adminActions.test.ts` `NAD-02 AC11:` (25:99, 24:00, 23:60, 2026-02-30) |
| C37: the one-send rule of "Excluir" and "Ignorar contato" has no test | `sales-view.tsx:76` and `contacts-view.tsx:83` carry `disabled`; the AC18 tests hold only Desativar, Criar cliente, origem Salvar and venda Salvar, so removing either attribute leaves them green | hold the `excluir` and `ignorar` requests, tap twice, assert one request || 21e17f5: `adminSales.test.ts` and `adminContacts.test.ts` `NAD-02 AC18:` (excluir, ignorar) |
| C34: forgetting the temporary password on leaving the page has no test | `new-store-view.tsx:23-27` (`pagehide`). `adminNewStore.test.ts` covers in-app back/forward and reload, both of which pass without this listener; it never leaves the document and returns | dispatch `pagehide` on the created screen and assert the password is gone || 21e17f5: `adminNewStore.test.ts` `NAD-02 AC15: sair da página...` |
| C19: the guard against rules repeated in Next is narrow | `adminView.test.ts:147-151` scans `web/app/admin` for query syntax only; `web/lib/admin.ts`, where the screens are read, is outside it, and a rule rewritten over a service's result would pass | include `web/lib/admin.ts` and forbid imports of `src/db` and `src/lib` values from the Next admin files || 21e17f5: `adminView.test.ts` `NAD-01 AC19:` (includes `web/lib/admin.ts`, forbids value imports of `src/db` and `src/lib`) |
| Rules in the diff that no test holds | `api/[...rota]/route.ts:46` - only QR code stores are tried through Next, so the Cloud API branch of Reativar is unproved there; `use-actions.ts:23` - a 404 refusal showing its own sentence; `waiting-view.tsx:15` and `use-waiting-count.ts:32` - refresh when the tab is seen again; `app.tsx:61` - client-side redirect to the only store; `app.tsx:84` - dropping a pending read when the next screen reads nothing (Novo cliente) | one case each in the matching `test/web/admin*.test.ts` || 21e17f5: `adminApi.test.ts` `NAD-02 AC13:` (Cloud API); `adminContacts.test.ts` `NAD-02 AC9:` (404); `adminWaiting.test.ts` `NAD-02 AC20:` (tab seen); `adminStores.test.ts` `NAD-01 AC18:` (client redirect); `adminNavigation.test.ts` `NAD-02 AC7:` (Novo cliente) |

## Own examples

Throwaway test at HEAD, removed afterwards.

- 60 days: a contact and a sale exactly 60 days old are listed, 1 ms older are not. Holds.
- Week clamp: at Sunday 23:59 the next Monday is brought back to the current week; at Monday 00:00 it opens. Holds.
- Empty set: with no store, the list, `unica` and the waiting view are empty. Holds.
- Sale date and time out of range: breaks (first finding).

## Spec against the captures

No contradiction found in the labels and controls of the captures opened (lojas, criado, relatorio, contatos, sem-resposta desktop; novo, vendas mobile). The visual comparison belongs to screens.md.
