# next-panel-store verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 12a5cca
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `browser captures/resultados-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C2 | `browser captures/resultados-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C3 | `results.test.ts` `NPS-01 AC3:` | no - compares the api with `loadResults`, but the no-duplication half only scans `api/resultados/route.ts`, not `page.tsx`, the view, the hooks or `web/lib` |
| C4 | `results.test.ts` `NPS-01 AC4:` (5 tests) | yes - with `resultsDto.test.ts` and `resultsSeries.test.ts` for the figures |
| C5 | `results.test.ts` `NPS-01 AC5:` | yes - for "Ver" it asserts dates, shortcut and two cards; chart and tables share the same state |
| C6 | `results.test.ts` `NPS-01 AC6:` | yes |
| C7 | `results.test.ts` `NPS-01 AC7:` | yes |
| C8 | `results.test.ts` `NPS-01 AC8:` | yes - both sides of the 5 s, abort and 500 |
| C9 | `results.test.ts` `NPS-01 AC9:` | yes |
| C10 | `results.test.ts` `NPS-01 AC10:` | yes |
| C11 | `webPeriod.test.ts` and `results.test.ts` `NPS-02 AC1:` | yes |
| C12 | `results.test.ts` `NPS-02 AC2:` | yes |
| C13 | `results.test.ts` `NPS-02 AC3:` | yes |
| C14 | `results.test.ts` `NPS-02 AC4:` | yes |
| C15 | `results.test.ts` `NPS-02 AC5:` (2 tests) | yes |
| C16 | `results.test.ts` `NPS-02 AC6:` | yes |
| C17 | `browser captures/funil-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C18 | `browser captures/funil-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C19 | `browser captures/funil-vazio-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C20 | `browser captures/funil-vazio-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C21 | `funnel.test.ts` `NPS-03 AC5:` | yes |
| C22 | `funnel.test.ts` `NPS-03 AC6:` | yes |
| C23 | `funnel.test.ts` `NPS-03 AC7:` | yes |
| C24 | `funnel.test.ts` `NPS-03 AC8:` | yes - zero and three contacts |
| C25 | `funnel.test.ts` `NPS-03 AC9:` | yes |
| C26 | `funnel.test.ts` `NPS-03 AC10:` | yes |
| C27 | `funnel.test.ts` `NPS-03 AC11:` | yes |
| C28 | `funnel.test.ts` `NPS-03 AC12:` | yes |
| C29 | `funnel.test.ts` `NPS-03 AC13:` | yes |
| C30 | `funnel.test.ts` `NPS-03 AC14:` | yes |
| C31 | `funnel.test.ts` `NPS-03 AC15:` | yes |
| C32 | `funnel.test.ts` `NPS-03 AC16:` | yes |
| C33 | `funnel.test.ts` `NPS-03 AC17:` | yes - add, arrow and delete, abort and 500 |
| C34 | `funnel.test.ts` `NPS-03 AC18:` (api and browser) | yes |
| C35 | `funnel.test.ts` (unit) `NPS-03 AC19:` (3 tests) | yes |
| C36 | `funnel.test.ts` `NPS-03 AC20:` (api and browser) | yes |
| C37 | `browser captures/whatsapp-conectado-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C38 | `browser captures/whatsapp-conectado-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C39 | `browser captures/whatsapp-desconectado-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C40 | `browser captures/whatsapp-desconectado-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C41 | `browser captures/whatsapp-qr-desktop.running.png` | not judged here - picture, left to `screens.md` |
| C42 | `browser captures/whatsapp-qr-mobile.running.png` | not judged here - picture, left to `screens.md` |
| C43 | `screen.test.ts` `NPS-04 AC7:` (2 tests) | yes |
| C44 | `screen.test.ts` `NPS-04 AC8:` | yes |
| C45 | `browser.test.ts` `NPS-04 AC9:` | yes - the selected test times `conectando`; `aguardando_qr` and `reconectando` are held by `C14` in the same file |
| C46 | `browser.test.ts` `NPS-04 AC10:` | yes |
| C47 | `browser.test.ts` `NPS-04 AC11:` | yes |
| C48 | `actions.test.ts` `NPS-05 AC1:` | yes |
| C49 | `actions.test.ts` `NPS-05 AC2:` | yes |
| C50 | `notice.test.ts` `NPS-05 AC3:` | yes |
| C51 | `notice.test.ts` `NPS-05 AC4:` | yes |
| C52 | `panelSale.test.ts` `NPS-05 AC5:` (2 tests) | yes |
| C53 | `actions.test.ts` `NPS-05 AC6:` (2 tests) | yes |
| C54 | `security.test.ts`, `results.test.ts`, `funnel.test.ts` `NPS-06 AC1:` | yes |
| C55 | `results.test.ts`, `funnel.test.ts` `NPS-06 AC2:` | yes |
| C56 | `funnel.test.ts` `NPS-06 AC3:` | yes |
| C57 | `results.test.ts`, `funnel.test.ts` `NPS-06 AC4:` | yes |
| C58 | `security.test.ts` `NPS-06 AC5:` | yes |
| C59 | `security.test.ts` `NPS-06 AC6:` (with `menu.test.ts`) | yes |
| C60 | `proxy.test.ts` `NPS-06 AC7:` | yes |
| C61 | `proxy.test.ts`, `panelCutover.test.ts`, `whatsappPanel.test.ts` `NPS-06 AC8:` | yes |
| C62 | `npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web` | yes - exit 0 in `proofs.md` |
| C63 | `browser.test.ts` `NPS EDGE1:` | yes |
| C64 | `funnel.test.ts` `NPS EDGE2:` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| C3 passes with a results rule repeated in the Next screen | `test/web/results.test.ts` `NPS-01 AC3:` reads only `web/app/painel/api/resultados/route.ts`. The other half compares the api with the same `loadResults`. No duplication was found by reading the code | scan every results file under `web/app/painel/resultados`, the route and `web/lib/period.ts` for the same imports and rules | 9c59395 - `NPS-01 AC3:` varre todos os arquivos da tela |
| The attendance line for chats still inside the first 24 h has no test | `resultsDto.ts` `aguardando` and `results-view.tsx` `atendimento.aguardando`: no file in `test/` mentions the text or the field, so dropping either passes. A throwaway example at HEAD gave the right text | assert the text in `resultsDto.test.ts` and on the screen with one waiting chat | 9c59395 - `RES-07 AC4:` e `NPS-01 AC4:` (aviso das 24 h) |
| A new-contacts tap that crosses an action has no test | `use-contacts.ts` `showFirstPage`: `if (reading.current !== seen) return reread();` can be removed and no test fails (`notice.test.ts` `NPS-05 AC3`/`AC4` run no action during the tap) | hold the tap's reading, run an action, release, and assert the list shows the action and the new contacts at page 1 | 9c59395 - `NPS-05 AC3: uma ação…`, que falha sem a linha |
| A new-contacts tap with an expired session has no test | `use-contacts.ts` `showFirstPage`: `if (res.status === 401) return toLogin();`; `notice.test.ts` taps only with success, abort and 500 | delete the session, tap, assert `/login` | 9c59395 - `NPS-05 AC3: o toque… sessão vencida` |

## Own examples

Throwaway tests at HEAD, removed afterwards; all behaved as the spec says.

- Period: 366 days has no notice and is kept; 367 is cut with `limite` and not kept; 31 days is daily and 32 weekly; one day and future dates survive encode and decode.
- Stage names: 40 letters after collapsing spaces is accepted, 41 refused, a differently cased duplicate refused, a non-string refused; the template fills an emptied funnel.
- Sale: allowed after "Não comprou" and after reopening; a second one is refused.
- Attendance with only a waiting chat: block not empty, waiting line shown, shares as dashes.

## Spec against the captures

Labels and controls of `resultados-desktop`, `funil-desktop` and `whatsapp-qr-mobile` were read against the code; no contradiction found. The other captures and the visual comparison are left to `screens.md`.

## Notes (no criterion, not findings)

- Back or forward whose reading fails leaves the address ahead of the numbers while it retries (`use-results.ts`); NPS-01 AC 8 speaks only of choosing a period.
- "Usar modelo sugerido" from a stale tab of a funnel that already has stages creates nothing and still says "Modelo criado." (as the removed Fastify route did).
- Ctrl/Cmd-click on a shortcut is left to the browser (`results-view.tsx` `plain`); no test.
