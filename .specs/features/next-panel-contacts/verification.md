# next-panel-contacts verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at b744bbb
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `browser captures/contatos-desktop.running.png` | not judged - captura, julgada em `screens.md` |
| C2 | `browser captures/contatos-mobile.running.png` | not judged - captura, julgada em `screens.md` |
| C3 | `web/api.test.ts` `NPC-01 AC3: a lista da API é a que listPanel devolve` | yes |
| C4 | `web/contacts.test.ts` `NPC-01 AC4: busca, origem, etapa, atalho e De/até` e `web/rows.test.ts` | yes |
| C5 | `web/api.test.ts` `NPC-01 AC5: origem desconhecida, data inválida` | yes |
| C6 | `web/contacts.test.ts` `NPC-01 AC6: os botões de página` | yes |
| C7 | `web/contacts.test.ts` `NPC-01 AC7:` | yes |
| C8 | `web/contacts.test.ts` `NPC-01 AC8:` | yes |
| C9 | `web/contacts.test.ts` `NPC-01 AC9:` | yes |
| C10 | `web/contacts.test.ts` `NPC-01 AC10:` | yes |
| C11 | `web/contacts.test.ts` `NPC-01 AC11:` | yes |
| C12 | `web/contacts.test.ts` `NPC-01 AC12:` | yes |
| C13 | `browser captures/venda-mobile.running.png` | not judged - captura, julgada em `screens.md` |
| C14 | `web/actions.test.ts` `NPC-02 AC2:` | yes |
| C15 | `web/actions.test.ts` `NPC-02 AC3:` | yes |
| C16 | `web/actions.test.ts` `NPC-02 AC4:` | yes |
| C17 | `web/actions.test.ts` `NPC-02 AC5:` | yes |
| C18 | `web/actions.test.ts` `NPC-02 AC6:` | yes |
| C19 | `web/actions.test.ts` `NPC-02 AC7:` | yes |
| C20 | `web/actions.test.ts` `NPC-02 AC8:` | yes |
| C21 | `web/actions.test.ts` `NPC-02 AC9:` | yes |
| C22 | `web/actions.test.ts` `NPC-02 AC10:` | yes |
| C23 | `panelSale.test.ts` `NPC-02 AC11:` | yes |
| C24 | `web/api.test.ts` `NPC-02 AC12:` | yes |
| C25 | `web/api.test.ts` `NPC-02 AC13:` | yes |
| C26 | `web/actions.test.ts` `NPC-02 AC14:` | yes |
| C27 | `web/api.test.ts` `NPC-02 AC15:` | yes |
| C28 | `web/memory.test.ts` `NPC-03 AC1:` | yes |
| C29 | `web/memory.test.ts` `NPC-03 AC2:` | yes |
| C30 | `web/memory.test.ts` `NPC-03 AC3:` | yes |
| C31 | `web/memory.test.ts` `NPC-03 AC4:` | yes |
| C32 | `web/memory.test.ts` `NPC-03 AC5:` | yes |
| C33 | `webFilters.test.ts` `NPC-03 AC6:` | yes |
| C34 | `web/memory.test.ts` `NPC-03 AC7:` | yes |
| C35 | `web/notice.test.ts` `NPC-04 AC1:` | yes |
| C36 | `web/notice.test.ts` `NPC-04 AC2:` | yes |
| C37 | `web/notice.test.ts` `NPC-04 AC3:` | yes |
| C38 | `web/notice.test.ts` `NPC-04 AC4:` | yes |
| C39 | `web/notice.test.ts` `NPC-04 AC5:` | yes |
| C40 | `web/notice.test.ts` `NPC-04 AC6:` | yes |
| C41 | `panelNewContacts.test.ts` `NPC-04 AC7:` | yes |
| C42 | `web/api.test.ts` `NPC-04 AC8:` | yes |
| C43 | `web/menu.test.ts` `NPC-05 AC1:` | yes |
| C44 | `web/menu.test.ts` `NPC-05 AC2:` | yes |
| C45 | `web/menu.test.ts` `NPC-05 AC3:` | yes |
| C46 | `web/menu.test.ts` `NPC-05 AC4:` | yes |
| C47 | `web/menu.test.ts` `NPC-05 AC5:` | yes |
| C48 | `web/menu.test.ts` `NPC-05 AC6:` | yes |
| C49 | `web/alerts.test.ts` `NPC-06 AC1:` | yes |
| C50 | `web/alerts.test.ts` `NPC-06 AC2:` | yes |
| C51 | `webAlerts.test.ts` `NPC-06 AC3:` | yes |
| C52 | `webAlerts.test.ts` `NPC-06 AC4:` | yes |
| C53 | `web/alerts.test.ts` `NPC-06 AC5:` | yes |
| C54 | `webAlerts.test.ts` `NPC-06 AC6:` | yes |
| C55 | `web/alerts.test.ts` `NPC-06 AC7:` | yes |
| C56 | `web/alerts.test.ts` `NPC-06 AC8:` | yes |
| C57 | `web/alerts.test.ts` `NPC-06 AC9:` | yes |
| C58 | `web/alerts.test.ts` `NPC-06 AC10:` | yes |
| C59 | `alertClick.test.ts` `ALRT C30:` | yes |
| C60 | `alertLeads.test.ts` `NPC-06 AC12:` | no - cobre o feed e a dispensa; nada sobre `/sw.js` nem `/manifest.webmanifest` |
| C61 | `web/session.test.ts` `NPC-07 AC1:` | no - falta o caso de loja inativa |
| C62 | `web/session.test.ts` `NPC-07 AC2:` | yes |
| C63 | `web/session.test.ts` `NPC-07 AC3:` | yes |
| C64 | `web/api.test.ts` `NPC-07 AC4:` | yes |
| C65 | `web/security.test.ts` `NPC-07 AC5:` | yes |
| C66 | `web/menu.test.ts` `NPC-07 AC6:` | yes |
| C67 | `web/compose.test.ts` `NPC-07 AC7:` | yes |
| C68 | `panelCutover.test.ts` `NPC-07 AC8:` | yes |
| C69 | `npm test && npm run typecheck && npm run build` | yes |
| C70 | `web/api.test.ts` `NPC-07 AC10:` | yes |
| C71 | `web/api.test.ts` `NPC-07 AC11:` | yes |
| C72 | comando `docker build` + `! ls node_modules/...` | no - passa se faltar um só dos três pacotes |
| C73 | comando `docker build` + `! ls node_modules/...` | no - passa se faltar um só dos dois; não olha `web/node_modules` nem outras dependências de desenvolvimento |
| C74 | `web/compose.test.ts` `NPC-08 AC3:` | yes |
| C75 | `web/compose.test.ts` `NPC-08 AC4:` | yes |
| C76 | comando `docker compose config web \| grep -q INTERNAL_API_TOKEN` | no - passa também quando o Compose aceita |
| C77 | comando `grep -q "antes do Next" README.md` | yes |
| C78 | `web/actions.test.ts` `NPC-EDGE 1:` | yes |
| C79 | `web/actions.test.ts` `NPC-EDGE 2:`, `web/notice.test.ts`, `web/alerts.test.ts` | yes |
| C80 | `web/actions.test.ts` `NPC-EDGE 3:` | yes |
| C81 | `web/memory.test.ts` `NPC-EDGE 4:` | yes |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| Um contato pode ficar com duas vendas. Com uma aba desatualizada, "Não comprou" sobrescreve um contato já vendido, "Desfazer" o reabre sem apagar a venda e "Vendeu" grava outra (NPC-02 AC11; Goal "nenhuma ação dupla grava duas vendas") | Exemplo no navegador, duas abas, em b744bbb: depois do "Não comprou" velho, `nao_comprou` com 1 venda; depois de "Desfazer", `aberto` com 1 venda; depois de "Vendeu", `vendeu` com 2 vendas. `markNotBought` (`src/services/panel.ts:201`) não confere o estado; `reopen` só apaga a venda quando o estado é `vendeu`. `saleCandidates` (`src/services/exports.ts`) não filtra pelo estado do contato, então por leitura do código as duas iriam ao Google Ads. O mesmo caminho passa por cima de uma venda já exportada | `markNotBought` não altera contato `vendeu` (lido dentro da transação), e a tela mostra o estado atual; teste com a sequência de quatro passos |89df277 - C23 (`NPC-02 AC11:` em panelSale e actions; teste do navegador em e56bdf1) |
| Falha de venda some sem aviso quando a janela é fechada com o pedido em andamento (NPC-02 AC10) | Exemplo no navegador: "Confirmar", "Cancelar", pedido abortado; nenhum `role=alert` na tela, o contato segue na lista. `use-contacts.ts` usa `quiet: true` e o erro vive só no `SaleDialog` desmontado. A janela de origem usa o mesmo caminho (por leitura, não exercitado) | Com a janela já fechada, gravar o erro em `errors[id]`; ou impedir fechar enquanto salva |e56bdf1 - `NPC-02 AC10:` com a janela fechada |
| A prova de C72 não prova a ausência dos três pacotes | `! ls a b c` é verdadeiro quando `ls` falha por qualquer um; `! ls /etc/hostname /nao-existe` passa. Conferido à parte: a imagem `tl-worker` atual não tem nenhum dos três | Testar cada pacote (`for p in ...; do test ! -e node_modules/$p \|\| exit 1; done`) |ea6c363 - C72 testa cada pacote |
| A prova de C73 tem o mesmo defeito e olha pouco | Mesma forma `! ls`; só `node_modules/playwright` e `node_modules/typescript`. Conferido à parte: a imagem `tl-web` atual não tem `playwright`, `typescript`, `tsx`, `drizzle-kit` nem `@types/node` em `node_modules` ou `web/node_modules` | Testar cada pacote, nas duas pastas |ea6c363 - C73 testa cada pacote nas duas pastas |
| A prova de C76 passa mesmo sem a recusa | Com `INTERNAL_API_TOKEN=abc`, `docker compose config web` imprime a variável e o `grep` casa. A regra em si está coberta por `compose.test.ts` `NPC-08 AC5` (confere o status diferente de 0) | Apontar a prova para esse teste, ou exigir também a saída com erro |ea6c363 - C76 aponta para `NPC-08 AC5:` |
| C61 não testa a loja inativa em `/painel` | `session.test.ts` `NPC-07 AC1` cobre sem cookie, token desconhecido e expirado. A loja inativa só é testada em `/painel/whatsapp` (C6 do spike) e na API | Acrescentar o caso em `NPC-07 AC1` |ea6c363 - C61, caso de loja inativa |
| C60 não prova o contrato de `/sw.js` e `/manifest.webmanifest` | Os testes `NPC-06 AC12:` não pedem nenhum dos dois; nenhum teste de `test/*.test.ts` cita o manifesto (`alertClick.test.ts` cobre só o clique do `sw.js`). Os dois arquivos não mudaram no diff | Teste que pede os dois ao Fastify e confere status, tipo e conteúdo |ea6c363 - C60, teste de `/sw.js` e do manifesto |

## Assertions that do not hold the value

Além das linhas "no" acima, sem virar achado:

- C3: a checagem de "web/ não repete a regra" é uma regex em dois arquivos de rota; `page.tsx` fica de fora (por leitura, só chama serviços).
- C4: no navegador só o atalho "Ontem" é clicado; "7 dias" e "30 dias" são conferidos pelo endereço (`rows.test.ts`).
- C12: o teste da tela cobre só o worker que não responde; a resposta com erro fica no teste do cliente (`worker.test.ts`).
- C26: a releitura é observada em "Não comprou" e num "Desfazer" que falha (etapa em C19), não em toda ação.
- C66: o teste abre `/painel/whatsapp`; `/painel` fica coberto indiretamente pelo layout comum e pela CSP de C65.
- Níveis: C51, C52 e C54 usam navegador falso, como a Test Coverage Matrix prevê para o núcleo dos alertas.

Regras no diff sem teste do Next, pela busca em `test/`: o chip "WhatsApp sem receber? Confira" (`page.tsx`), o parágrafo de período com "Voltar para hoje" e a saída do aviso depois de 8 s (`toast.tsx`). "Voltar para hoje" aponta para `/painel?q=` e por isso também apaga os filtros guardados, o que a spec só pede de "Limpar".

## Own examples

- "Uma única venda": a sequência com aba desatualizada quebrou (primeiro achado).
- "A falha aparece junto do contato": fechar a janela durante o pedido quebrou (segundo achado).

## Notes

- Os exemplos descartáveis foram um arquivo em `test/web/`, rodado contra o build já existente em `web/.next` (sem reconstruir) e removido. Os testes de `proofs.md` não foram rodados de novo.
- C1, C2 e C13 e a comparação com as capturas ficam com `screens.md`.
- O aviso de contatos novos compara `firstMessageAt` (hora da mensagem no WhatsApp) com o instante da leitura, como a spec define; um contato entregue com atraso (reconexão) não seria anunciado. Lido no código, não exercitado.
