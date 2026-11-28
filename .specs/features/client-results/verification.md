# Tela Resultados do painel verification

**Verdict**: PASS
**Proofs**: `proofs.md` at 2213187
**Verifier**: self-verified (degraded - no sub-agent): the author read each check's test and ran its own examples, because the user did not ask for sub-agents

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `resultsScreen.test.ts` `RES-01 AC1: /painel/resultados abre nos últimos 7 dias e marca 7 dias` | yes |
| C2 | `resultsScreen.test.ts` `RES-01 AC2: os atalhos 30 e 90 dias mostram 30 e 90 dias até hoje` | yes |
| C3 | `resultsScreen.test.ts` `RES-01 AC3: De e Até válidos mostram o período entre as datas, sem atalho marcado` | yes |
| C4 | `resultsScreen.test.ts` `RES-01 AC4: De depois de Até mostra 7 dias com o aviso` | yes |
| C5 | `resultsScreen.test.ts` `RES-01 AC5: acima de 366 dias mostra 366 dias até a data Até com o aviso` | yes |
| C6 | `resultsView.test.ts` `RES-02 AC6: o cartão Conversas mostra os contatos com primeira mensagem no período` | yes |
| C7 | `resultsView.test.ts` `RES-02 AC7: os cartões Vendas e Valor vendido mostram a quantidade e a soma do período` | yes |
| C8 | `resultsView.test.ts` `RES-02 AC8: Ticket médio e Maior venda mostram o valor dividido e a maior venda` | yes |
| C9 | `resultsView.test.ts` `RES-02 AC9: sem vendas, Ticket médio e Maior venda mostram traço` | yes |
| C10 | `resultsView.test.ts` `RES-02 AC10: Taxa de conversão mostra os Vendeu do período sobre os contatos, com uma casa decimal` | yes - 50,0%, 40,0% and 33,3% pin the one-decimal rounding |
| C11 | `resultsView.test.ts` `RES-02 AC11: sem conversas, Taxa de conversão mostra traço` | yes |
| C12 | `resultsView.test.ts` `RES-03 AC12: até 31 dias o gráfico traz uma barra de conversas e uma de vendas por dia` | yes |
| C13 | `resultsView.test.ts` `RES-03 AC13: acima de 31 dias o gráfico traz uma barra por semana, cortada nas pontas` | yes |
| C14 | `resultsView.test.ts` `RES-03 AC14: cada barra tem texto acessível com a data e a quantidade` | yes |
| C15 | `resultsView.test.ts` `RES-02 AC15: sem conversas nem vendas aparece a mensagem no lugar do gráfico e dos quadros` | yes |
| C16 | `resultsView.test.ts` `RES-02 AC16: contatos do período em aberto geram o aviso de marcação` | yes |
| C17 | `resultsView.test.ts` `RES-04 AC17: o quadro Por origem lista as origens com conversas ou vendas, da maior para a menor` | yes |
| C18 | `resultsView.test.ts` `RES-04 AC18: o quadro Por campanha só considera contatos de anúncio e ordena por conversas` | yes |
| C19 | `resultsView.test.ts` `RES-04 AC19: o quadro Por etapa lista as etapas na ordem do funil e Sem etapa quando há` | yes |
| C20 | `resultsView.test.ts` `RES-04 AC20: loja sem etapas não mostra o quadro Por etapa` | yes |
| C21 | `resultsScreen.test.ts` `RES-05 AC21: a tela não mostra gasto, custo, cliques de anúncio, impressões nem retorno` | yes - whole-page regex plus the seeded spend figures |
| C22 | `resultsScreen.test.ts` `RES-05 AC22: a tela não mostra nome, telefone nem texto de conversa` | yes - name, phone, formatted phone and its last digits all absent |
| C23 | `resultsScreen.test.ts` `RES-06 AC1: o menu mostra Resultados entre Contatos e Funil e o marca na própria tela` | yes |
| C24 | `resultsScreen.test.ts` `RES-06 AC2: cada loja só enxerga os próprios números` | yes - two stores log in separately and each sees only its own numbers |
| C25 | `resultsScreen.test.ts` `RES-06 AC3: sem login a tela redireciona para o login` | yes |
| C26 | `resultsScreen.test.ts` `RES-06 AC4: o administrador é redirecionado para a página inicial dele` | yes |
| C27 | `resultsView.test.ts` `RES-06 AC5: cada tabela fica dentro de table-wrap` | yes |
| C28 | `resultsView.test.ts` `RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento` | yes |
| C29 | `resultsView.test.ts` `RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem` | yes |
| C30 | `resultsScreen.test.ts` `RES-07 AC3: loja com análise desligada não vê o bloco Atendimento` | yes - a conversation exists, mode is off, block absent; C32 shows the block with the mode on |
| C31 | `resultsView.test.ts` `RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela` | yes |
| C32 | `resultsScreen.test.ts` `RES-07 AC5: o atendimento conta o mesmo período e fuso dos outros blocos` | yes |
| C33 | `resultsNumbers.test.ts` `RES-02 edge: venda de contato de antes do período conta a venda e não a conversa` | yes |
| C34 | `resultsNumbers.test.ts` `RES-02 edge: venda apagada fica fora de vendas e valor` | yes - now deletes through the admin service (after finding 1) |
| C35 | `resultsBreakdown.test.ts` `RES-04 edge: anúncio sem campanha nem UTM vai para Anúncio (campanha não identificada)` | yes |
| C36 | `resultsScreen.test.ts` `RES-01 edge: atalho desconhecido ou data inválida abrem os 7 dias sem aviso` | yes |
| C37 | `resultsView.test.ts` `RES-02 edge: loja sem contatos mostra zeros e a mensagem de período vazio` | yes |
| C38 | `resultsView.test.ts` `RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta` | yes - 2 answered of 3, and 0 when only unanswered exist |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| C34 deleted the sale row with a raw `db.delete`, not through the admin's `deleteSale`, which also reopens a contact left with no sale | `test/resultsNumbers.test.ts`, test `RES-02 edge: venda apagada fica fora de vendas e valor` | delete through `services/sales.ts deleteSale` in the seed helper | 2213187 - C34 |
| "Conversas atendidas" had no criterion: the spec named the card, not its count (total minus "Sem resposta" was chosen in T7) | `src/views/results.ts` `attendanceBlock` | appended RES-08 AC6 to the spec and check C38 | 2213187 - C38 |

Own examples, run at `HEAD` as throwaway tests and not committed: a sale at 23:59:59.999 of the last day counts and one at 00:00 of the next day does not; a sale one millisecond before the first day is out; the series totals equal the Conversas card and the origin rows for four odd periods (a single day, 31 days, 32 days, 120 days spanning weeks); a contact marked "Vendeu" with no sale row counts in the rate and not in Vendas; two stores with funnel stages never share stages. All held.
