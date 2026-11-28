# unanswered-lead-alert verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at bcff016
**Verifier**: independent sub-agent (author != verifier)

Mutants M1-M12 ran in a throwaway copy of `bcff016` in the session scratchpad, one test file at a time. The project's source and tests were not changed, and the copy was removed. M7 (no lower period bound in `countOverdueWaits`) was caught by C57. All the others survived the test files listed with each finding. The full suite was not run.

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `alertPanel.test.ts` `o bloco mostra o lead em aberto com espera estourada, com nome ou telefone e o tempo corrido desde o começo da espera` | yes |
| C2 | `alertPanel.test.ts` `com menos minutos úteis que o prazo o lead fica fora` | yes |
| C3 | `alertPanel.test.ts` `com prazo 30 e fechamento às 18:00, mensagem às 17:50 estoura aos 20 minutos do dia aberto seguinte` | yes |
| C4 | `alertPanel.test.ts` `mensagens seguidas do lead mantêm o começo da espera na primeira` | yes |
| C5 | `alertPanel.test.ts` `a resposta da loja tira o lead do bloco` | yes |
| C6 | `alertPanel.test.ts` `marcar Vendeu ou Não comprou tira o lead do bloco` | yes |
| C7 | `alertPanel.test.ts` `reabrir um contato com espera estourada sem resposta o traz de volta` | yes |
| C8 | `alertPanel.test.ts` `7 dias depois da última mensagem do lead ele sai` | yes |
| C9 | `alertPanel.test.ts` `número limpo ou ignorado fica fora` | yes |
| C10 | `alertPanel.test.ts` `loja Desligado, Cloud API ou inativa não tem bloco, contador nem controles` | yes |
| C11 | `alertPanel.test.ts` `o bloco vai da espera mais antiga para a mais nova` | yes |
| C12 | `alertPanel.test.ts` `sem espera estourada não há bloco nem contador` | yes |
| C13 | `alertPanel.test.ts` `o item Contatos mostra a quantidade em todas as páginas do painel` | yes |
| C14 | `alertRefresh.test.ts` `a página consulta a cada 30 s e troca bloco e contador sem recarregar nem tocar nos campos` | no - runs `alerts.js` directly in `node:vm`; no test asserts that a page loads the script, so with the `<script>` tag removed nothing polls and the tests stay green (M5) |
| C15 | `alertRefresh.test.ts` `consulta que falha mantém bloco e contador e a seguinte volta a tentar` | yes |
| C16 | `alertRefresh.test.ts` `sessão expirada leva a página para /login` | yes |
| C17 | `alertPanel.test.ts` `WhatsApp não conectado mostra o aviso de lista desatualizada` | yes |
| C18 | `alertPanel.test.ts` `cada loja vê só as próprias esperas` | yes |
| C19 | `alertPanel.test.ts` `bloco e consulta não trazem texto nem áudio de conversa` | yes |
| C20 | `alertNotify.test.ts` `sem ativação há o botão Ativar alertas e nada toca nem notifica` | no - asserts `alertControls()` alone, never that Contatos renders it (M3); the `prefLabels` hidden assertion equals the fake DOM default |
| C21 | `alertNotify.test.ts` `Ativar alertas pede a permissão, liga som e notificação e toca uma vez` | yes |
| C22 | `alertNotify.test.ts` `permissão negada ou ausente mantém o som e mostra o texto de notificações bloqueadas` | yes |
| C23 | `alertNotify.test.ts` `Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar` | yes |
| C24 | `alertNotify.test.ts` `espera nova estourada toca o som ligado e mostra a notificação ligada e permitida, também com a página escondida` | yes |
| C25 | `alertNotify.test.ts` `cada espera avisa uma vez por navegador, mesmo depois de recarregar` | yes |
| C26 | `alertNotify.test.ts` `duas abas dão um só som e uma só notificação` | yes |
| C27 | `alertNotify.test.ts` `nova espera depois de uma resposta avisa de novo` | no - the two wait keys are typed by hand (`1:10`, `1:99`); the server key can drop `startAt` and a new wait is never announced (M1) |
| C28 | `alertNotify.test.ts` `uma espera nova usa o título "Lead sem resposta" e o corpo "<nome ou telefone> espera há <tempo>"` | yes |
| C29 | `alertNotify.test.ts` `duas ou mais esperas novas tocam uma vez e mostram "<N> leads sem resposta"` | no - `summaryTitle` comes from the fake `answer()`, not from `alertFeed`; the server text is asserted nowhere (M2) |
| C30 | `alertClick.test.ts` `clicar na notificação foca ou abre o TraceLead em Contatos` | yes |
| C31 | `alertNotify.test.ts` `som bloqueado mostra "Toque na tela para liberar o som dos alertas." até o toque` | yes |
| C32 | `alertNotify.test.ts` `com o WhatsApp não conectado não há som nem notificação, e a espera avisa depois de reconectar` | yes |
| C33 | `alertPanel.test.ts` `Não precisa responder tira o lead e atualiza o contador sem mudar status, funil, vendas nem exportações` | no - the only dismissed lead has one message, so `startAt` equals `lastClientAt`; the form can post `startAt` and the test passes (M4) |
| C34 | `alertWaits.test.ts` `mensagem nova de um dispensado começa uma espera nova nela` | yes |
| C35 | `alertWaits.test.ts` `a dispensa vale só até a mensagem que a tela mostrava` | yes |
| C36 | `alertWaits.test.ts` `dispensa repetida não dá erro e grava uma linha` | yes |
| C37 | `alertPanel.test.ts` `contato de outra loja ou inexistente responde 404 sem gravar` | yes |
| C38 | `alertSettings.test.ts` `o prazo é 30 para toda loja não alterada` | yes |
| C39 | `alertSettings.test.ts` `prazo inteiro de 5 a 480 salvo vale na consulta seguinte` | yes |
| C40 | `alertSettings.test.ts` `prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada` | yes |
| C41 | `alertSettings.test.ts` `loja Desligado mostra em Sistema que não há alerta e como ligar` | yes |
| C42 | `alertSettings.test.ts` `loja Cloud API mostra em Sistema que não há alerta nesse modo` | yes |
| C43 | `alertAdmin.test.ts` `a página Sem resposta agrupa por loja as esperas pelas regras do bloco da loja` | yes |
| C44 | `alertAdmin.test.ts` `a página lista as lojas ativas sem alerta e o motivo` | yes |
| C45 | `alertAdmin.test.ts` `as páginas do admin com menu têm o acesso com o total, atualizado a cada 30 s` | no - asserts the link, count and feed attributes and runs the script in `node:vm`, but not that admin pages load `alerts.js` (M5) |
| C46 | `alertAdmin.test.ts` `sem espera a página mostra "Nenhum lead sem resposta acima do prazo."` | yes |
| C47 | `alertAdmin.test.ts` `loja com WhatsApp desconectado leva o aviso junto do nome` | yes |
| C48 | `alertAdmin.test.ts` `no admin não há som, pedido de permissão nem notificação` | yes |
| C49 | `alertAdmin.test.ts` `quem não é admin não acessa a página nem a consulta` | yes |
| C50 | `alertResults.test.ts` `Hoje mostra o dia atual no fuso da loja com o atalho marcado` | no - the store and the expected day both use America/Sao_Paulo; a route that ignores `client.timezone` passes (M11) |
| C51 | `alertResults.test.ts` `Ontem mostra o dia anterior com o atalho marcado` | no - same as C50: no store in another timezone (M11) |
| C52 | `alertResults.test.ts` `o cartão Não comprou conta os contatos hoje Não comprou marcados no período` | no - one store only and no "Não comprou" mark after the queried period ends; dropping the store filter (M9) or the upper bound (M10) passes |
| C53 | `alertResults.test.ts` `Esperas acima do prazo conta as que estouraram no período, mesmo respondidas depois, só em loja com alerta` | no - only yesterday is queried, with every deadline already past; counting waits not yet due passes (M8) |
| C54 | `alertResults.test.ts` `espera dispensada não conta` | yes |
| C55 | `alertResults.test.ts` `contato já marcado quando o prazo venceria não conta` | no - never reopens or re-marks the contact; the claim is false on a lead marked before the deadline and reopened later (own example) |
| C56 | `alertResults.test.ts` `conversa limpa com espera sem resposta não conta` | yes |
| C57 | `alertResults.test.ts` `período sem conversa nova mas com espera estourada mostra os cartões de Atendimento` | yes |
| C58 | `alertDeadline.test.ts` `com os sete dias fechados nenhuma espera estoura` | yes |
| C59 | `alertDeadline.test.ts` `mensagem fora do horário começa a somar na abertura seguinte` | yes |
| C60 | `alertWaits.test.ts` `contato sem conversa registrada fica fora` | yes |
| C61 | `alertWaits.test.ts` `conversa sem nenhuma resposta começa a espera na primeira mensagem do lead` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Results AC 6 breaks when the contact changes after the deadline: a wait is counted although the lead was already marked when it would fall due (C55) | Own example at HEAD with the real services: lead writes 10:00, `markNotBought` 10:10, count for that day is 0; after `reopen` the next day it is 1. `src/services/waits.ts:182` reads only the current `status` and `statusAt`, and `reopen` overwrites both. By the same line, a later re-mark that moves `statusAt` past the deadline would also count it (read from the code, not run) | Decide the status at the deadline from data that survives reopening or re-marking (needs mark history), or take the limit to the user as a spec change; add the reopen case to the C55 test |e508898: C55 cobre reabrir, marcar de novo, vender depois e venda excluída ou movida |
| The server's wait key is untested: it can break "announce again on a new wait" with the tests green (C27; Sound AC 6 and 8) | M1: `key: `${l.contactId}`` in `src/views/alerts.ts` passes `alertNotify` and `alertPanel`. C25, C26 and C27 use hand-typed keys; C19 asserts only the property names | Assert `items[].key` from the real feed: same value across polls and further lead messages, different after a store reply and a new wait |820426b: C27 usa as chaves de alertFeed |
| The server's grouped notification title is untested (C29; Sound AC 10) | M2: `summaryTitle: 'Avisos'` passes `alertNotify` and `alertPanel`; the browser test supplies its own `'{n} leads sem resposta'` | Feed C29 from `alertFeed`, or assert its `summaryTitle` |820426b: C29 usa o summaryTitle de alertFeed |
| No test shows that Contatos of a store with the alert renders "Ativar alertas" and the switches (C20; Sound AC 1 and 4) | M3: removing `alertControls()` from `panelPage` passes `alertNotify`, `alertPanel` and `alertAdmin`; the only page assertions on these marks are absences (C10, C48). M6: removing `data-alert-sound` from the markup passes `alertNotify` and `alertPanel`, because the fake DOM invents the selectors | In an `app.inject` test, assert `/painel` has `data-alert-enable`, `data-alert-sound`, `data-alert-notify`, both `data-alert-pref` labels, `data-alert-blocked`, and `data-alert-gesture` |820426b: C20 confere os controles na página /painel servida |
| No test shows that any page loads `alerts.js` (C14, C45; panel AC 14, admin AC 8, all of the sound story) | M5: removing the `alerts.js` script tag from `src/views/layout.ts` passes `alertPanel`, `alertAdmin`, `alertNotify` and `alertRefresh` | Assert the script tag on a panel page and an admin page and that its URL answers 200 |820426b: C14 e C45 conferem a tag e o endereço de alerts.js |
| The dismiss form can send the wrong instant: with several lead messages, "Não precisa responder" would dismiss only the first and the lead would stay listed (C33; Dismiss AC 1 and 3) | M4: `value="${l.startAt}"` in `src/views/alerts.ts` passes `alertPanel` and `alertWaits`; C33's dismissed lead has one message | In C33, give the lead two or more messages, assert `ate` is the last one, post the value read from the page and see the lead leave |820426b: C33 com duas mensagens e `ate` lido da página |
| "Esperas acima do prazo" has no test that excludes a wait not yet due (C53; Results AC 4) | M8: removing `due > now` at `src/services/waits.ts:180` passes `alertResults`. HEAD is correct on my example (a lead 1 minute old counts 0 today) | Query today with a lead still inside the deadline and expect it left out |e508898: C53 consulta hoje com espera ainda no prazo |
| "Não comprou" has no test for store isolation or the end of the period (C52; Results AC 3) | M9: dropping `eq(contacts.clientId, client.id)` from the new query in `src/services/results.ts` passes `alertResults`, `resultsPeriod`, `resultsScreen`, `resultsNumbers`, `resultsBreakdown`, `resultsSeries`, `resultsView`. M10: dropping `lt(contacts.statusAt, to)` passes the same files. HEAD has both filters | Add a second store with a "Não comprou" in the period, and a mark today that "Ontem" must leave out |e508898: C52 com segunda loja e marca depois do período |
| "Hoje" and "Ontem" are never proven to use the store's timezone (C50, C51; Results AC 1 and 2) | M11: `localDate(Date.now(), 'America/Sao_Paulo')` in `/painel/resultados` passes `alertResults` and `resultsScreen` | Use a store whose local date differs from Sao Paulo's at a fixed or chosen instant (for example a zone far east or west) |e508898: C50 e C51 com loja em outro fuso |
| A browser rule the diff added has no test: the swapped block must be handed to htmx | M12: removing `env.htmx.process(box)` in `public/alerts.js` passes `alertRefresh`, `alertNotify` and `alertAdmin`; no fake supplies `htmx`. Without it, a dismiss form from a poll would submit natively and reload the page. Also untested, by reading: focus restore in `showBlock`, and the `new Notification` fallback with its `onclick` when there is no service worker (C30 covers only `sw.js`) | Give the fake an `htmx` and assert `process` gets the container after a poll; add one case each for focus restore and the fallback click |820426b: C14 confere htmx.process; testes novos de foco e de notificação sem service worker |

## Own examples

| Rule | Example at HEAD | Result |
| --- | --- | --- |
| Business-minute deadline | 480 min from Friday 18:00 (exactly closing); 480 min from Saturday 17:00 across the closed Sunday | holds - Saturday 16:00; Monday 15:00 |
| Deadline setting 5 to 480 | `5`, `480`, ` 30 `, `0030` accepted; `4`, `481`, `1e2`, `0x1E`, `5.0`, `+30` refused | holds |
| Overdue list and count | store with no chats; 300 overdue leads, oldest first; a lead 1 minute old today; a reply exactly at the deadline | holds - 0 and 0; 300 in order; 0; 0 |
| Dismiss with two lead messages | dismiss up to the second | holds - the lead leaves |
| Results AC 6 | marked before the deadline, reopened later | **breaks** - see the first finding |

## Looser assertions and layers

- C2's selected test tries 25 minutes against a deadline of 30. The 29/30 boundary is in the test with no check ID `esperas: o prazo da loja decide quando entra`, and C3 holds 08:19/08:20, so C2 is marked yes.
- C27 and C29 prove server-owned values at the browser layer with hand-made data. C20 proves a page criterion on the view function alone, while the Test Coverage Matrix asks `app.inject` for views.
- C16 covers only the redirected-to-`/login` answer, not the `401` branch.
- No capture binds this feature, so there is no spec-against-capture comparison.
