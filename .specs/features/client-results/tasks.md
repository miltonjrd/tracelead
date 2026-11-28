# Tela Resultados do painel Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: inline below (sem `design.md`: sem decisão de arquitetura nova; segue serviço + view + rota como `attendance`/`conversations`)
**Status**: Approved
**Approved**: 2026-11-28 - user: "Aprovo"
**Build**: `npm run build; npm run typecheck`
**Run results**: `npx tsx --test --test-reporter=spec test/results*.test.ts`

---

## Design (inline)

- `src/services/results.ts` (novo): `resolveResultsPeriod(query, today)` devolve `{ de, ate, atalho: '7'|'30'|'90'|null, notice: 'invertido'|'limite'|null }`; `resultsReport(db, client, period, now)` devolve os números, a série, os quadros e os pendentes, sempre com `client_id` da loja. Não lê `ad_spend` para valores, só para os nomes das campanhas.
- `src/views/results.ts` (novo): `resultsPage(report, client, period, attendance, notice)`. Gráfico em SVG gerado no servidor, sem biblioteca. O bloco Atendimento reaproveita `BUCKET_LABEL` de `src/views/conversations.ts`.
- `src/routes/panel.ts`: `GET /painel/resultados` dentro do `requireRole('client')` que já existe; chama `attendanceReport` só quando `client.conversationMode !== 'off'`.
- `src/views/panel.ts`: item "Resultados" em `panelNav`.
- Nomes de campanha seguem a regra de `weeklyReport` (`src/services/report.ts`), reescrita aqui para um período qualquer; `weeklyReport` não muda.

## Test Coverage Matrix

> Generated from codebase and spec - confirm before Execute. Guidelines found: none (`README.md` e `PRODUCT.md` não definem cobertura) - strong defaults applied; estilo e local seguem `test/*.test.ts` (node:test + `tsx --test`, `setup()` e `login()` de `test/helpers.ts`).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Service (`src/services/results.ts`) | unit | Todos os ramos; 1:1 com os critérios e com cada caso de borda listado | `test/results*.test.ts` | `npx tsx --test test/results*.test.ts` |
| View (`src/views/results.ts`, `src/views/panel.ts`) | unit | Cada texto, cartão e quadro do critério, com o relatório real do serviço | `test/resultsView.test.ts` | `npx tsx --test test/results*.test.ts` |
| Route (`src/routes/panel.ts`) | integration | Caminho feliz, período inválido, acesso sem login e de admin, isolamento entre lojas | `test/resultsScreen.test.ts` | `npx tsx --test test/results*.test.ts` |

## Gate Check Commands

> Generated from codebase - confirm before Execute. O `npm test` inteiro já tem 8 testes vermelhos antes de qualquer mudança (7 de `convContentStore`/`convRecorder` e 1 de `convListScreen`, só quando a suíte roda junta; cada arquivo passa sozinho). O gate não depende deles.

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas com testes unitários | `npx tsx --test test/results*.test.ts` |
| Full | Tarefa que toca rota ou menu do painel | `npx tsx --test test/results*.test.ts test/funnel.test.ts test/whatsappPanel.test.ts test/flow.test.ts test/convScreen.test.ts` |
| Build | Fim de cada fase e última tarefa | `npm run build; npm run typecheck; npx tsx --test test/results*.test.ts test/funnel.test.ts test/whatsappPanel.test.ts test/flow.test.ts test/convScreen.test.ts` |

---

## Execution Plan

### Phase 1: Serviço

```
T1 → T2 → T3 → T4
```

### Phase 2: Tela

```
T5 → T6 → T7
```

### Phase 3: Rota e menu

```
T8 → T9
```

---

## Task Breakdown

### T1: Resolver o período da tela

**What**: `resolveResultsPeriod` lê `atalho`, `de` e `ate` da URL e devolve o período, o atalho marcado e o aviso.
**Where**: `src/services/results.ts`
**Depends on**: None
**Reuses**: `isIsoDate`, `addDays` de `src/lib/time.ts`; o padrão de `resolvePeriod` em `src/routes/conversations.ts`
**Requirement**: RES-01

**Done when**:

- [x] Sem parâmetros, ou com atalho desconhecido, ou com data inválida: 7 dias até hoje, atalho `7`, sem aviso.
- [x] `atalho=30` e `atalho=90` terminam hoje.
- [x] `de` e `ate` válidos viram o período, `atalho` nulo; `de` depois de `ate` volta aos 7 dias com aviso `invertido`.
- [x] Período acima de 366 dias vira 366 dias terminando em `ate`, com aviso `limite`.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T2: Números do período

**What**: `resultsReport` devolve conversas, vendas, valor, ticket médio, maior venda, taxa de conversão e contatos pendentes, só da loja pedida.
**Where**: `src/services/results.ts`
**Depends on**: T1
**Reuses**: consultas de `weeklyReport` em `src/services/report.ts` (mesmas datas: conversas pela primeira mensagem, vendas por `soldAt`)
**Requirement**: RES-02

**Done when**:

- [x] Conversas = contatos com primeira mensagem no período; vendas e valor = vendas com `soldAt` no período.
- [x] Ticket médio e maior venda são nulos sem vendas; taxa = contatos do período com status `vendeu` ÷ contatos do período, nula sem conversas.
- [x] Pendentes = contatos do período com status `aberto`.
- [x] Venda de contato de antes do período conta a venda e não a conversa; venda apagada fica fora.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T3: Série do gráfico

**What**: `resultsReport` devolve a série: um ponto por dia até 31 dias, um por semana (segunda a domingo, cortada nas pontas) acima disso, cada ponto com conversas e vendas.
**Where**: `src/services/results.ts`
**Depends on**: T2
**Reuses**: `weekStart`, `addDays`, `localDate` de `src/lib/time.ts`
**Requirement**: RES-03

**Done when**:

- [x] Período de 31 dias ou menos: um ponto por dia, inclusive os dias zerados.
- [x] Período acima de 31 dias: um ponto por semana, com a primeira e a última cortadas pelo período.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T4: Quadros por origem, campanha e etapa

**What**: `resultsReport` devolve as linhas por origem, por campanha (só contatos de anúncio) e por etapa do funil.
**Where**: `src/services/results.ts`
**Depends on**: T3
**Reuses**: regra de nome e chave de campanha de `src/services/report.ts`; `funnelStages` de `src/db/schema.ts`
**Requirement**: RES-04

**Done when**:

- [x] Origem e campanha: só linhas com conversas ou vendas, ordenadas por conversas, da maior para a menor.
- [x] Anúncio sem campanha nem UTM vira "Anúncio (campanha não identificada)".
- [x] Etapas na ordem do funil, mais "Sem etapa" quando há contato sem etapa; sem etapas na loja, a lista vem vazia.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T5: Página: período, cartões e avisos

**What**: `resultsPage` desenha o título, os atalhos, o formulário De/Até, os avisos de período, os seis cartões e o aviso de contatos sem marcação.
**Where**: `src/views/results.ts`
**Depends on**: Phase 1 concluída
**Reuses**: classes `.page-head`, `.segmented`, `.period-form`, `.tiles`, `.tile` de `public/app.css`; `periodHead` de `src/views/conversations.ts` como modelo; `formatMoney` de `src/lib/format.ts`
**Requirement**: RES-02, RES-05

**Done when**:

- [x] Cartões Conversas, Vendas, Valor vendido, Ticket médio, Maior venda e Taxa de conversão (uma casa decimal, "—" quando vazio).
- [x] Aviso "N contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa." quando há pendentes.
- [x] Os avisos de período `invertido` e `limite` com o texto exato do spec.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T6: Página: gráfico e quadros

**What**: `resultsPage` desenha o gráfico de barras em SVG, os quadros por origem, campanha e etapa, e a mensagem de período vazio.
**Where**: `src/views/results.ts`
**Depends on**: T5
**Reuses**: classes `.table-wrap`, `.section-title`, `.num`, `.empty` de `public/app.css`; `ORIGEM_LABEL` de `src/views/labels.ts`; cores de `DESIGN.md`
**Requirement**: RES-03, RES-04, RES-06

**Done when**:

- [x] Gráfico com duas barras por ponto, cada uma com `<title>` do tipo "12/11: 5 conversas".
- [x] Sem conversas nem vendas: "Nenhuma conversa nem venda neste período." no lugar do gráfico e dos quadros.
- [x] Quadros "Por origem", "Por campanha" e "Por etapa do funil" (omitido sem etapas), cada tabela dentro de `.table-wrap`.
- [x] Nenhum texto de gasto, custo, cliques, impressões, retorno, nome, telefone ou conversa.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T7: Página: bloco Atendimento

**What**: `resultsPage` desenha o bloco "Atendimento" quando recebe o relatório de atendimento.
**Where**: `src/views/results.ts`
**Depends on**: T6
**Reuses**: `BUCKET_LABEL`, `bandsTable` e `formatSpan` de `src/views/conversations.ts` (exportar o que faltar)
**Requirement**: RES-07

**Done when**:

- [x] Cartões "Conversas atendidas", "Mediana da primeira resposta", "Sem resposta" e "Conversas com follow-up".
- [x] Tabela "Tempo da primeira resposta" com as cinco faixas, número e porcentagem.
- [x] Sem relatório de atendimento, o bloco não aparece; sem conversas no período: "Nenhuma conversa registrada neste período."
- [x] Gate check passes: `npx tsx --test test/results*.test.ts`

**Tests**: unit
**Gate**: quick

---

### T8: Item "Resultados" no menu

**What**: `panelNav` ganha o item "Resultados" entre "Contatos" e "Funil".
**Where**: `src/views/panel.ts`
**Depends on**: Phase 2 concluída
**Reuses**: o `link()` que já monta os outros itens
**Requirement**: RES-06

**Done when**:

- [x] O tipo de `active` aceita `'resultados'` e o link leva a `/painel/resultados`.
- [x] As outras telas do painel mostram o item, na ordem Contatos, Resultados, Funil, WhatsApp.
- [x] Gate check passes: `npx tsx --test test/results*.test.ts test/funnel.test.ts test/whatsappPanel.test.ts test/flow.test.ts test/convScreen.test.ts`

**Tests**: unit
**Gate**: full

---

### T9: Rota `/painel/resultados`

**What**: `GET /painel/resultados` junta período, relatório, atendimento (só com análise ligada) e a página.
**Where**: `src/routes/panel.ts`
**Depends on**: T8
**Reuses**: `currentClient`, `requireRole('client')`, `page`, `panelNav`; `attendanceReport` de `src/services/attendance.ts`; `fromLocal` de `src/lib/time.ts`
**Requirement**: RES-01, RES-05, RES-06, RES-07

**Done when**:

- [x] A tela abre nos 7 dias, aceita os atalhos e De/Até, e mostra os avisos.
- [x] Sem login vai para `/login`; admin vai para a página inicial dele; cada loja vê só os próprios números.
- [x] Loja com análise ligada recebe o atendimento do mesmo período e fuso; loja "Desligado" não.
- [x] Com gasto sincronizado e contato com nome e telefone, a página não mostra nenhum dos dois.
- [x] Gate check passes: `npm run build; npm run typecheck; npx tsx --test test/results*.test.ts test/funnel.test.ts test/whatsappPanel.test.ts test/flow.test.ts test/convScreen.test.ts`

**Tests**: integration
**Gate**: build

---

## Checks

**C1** - `/painel/resultados` sem parâmetros mostra de 6 dias atrás até hoje, com "7 dias" marcado (RES-01, AC 1)
Proof: run results | ✔ RES-01 AC1: /painel/resultados abre nos últimos 7 dias e marca 7 dias

**C2** - Os atalhos 30 e 90 dias mostram 30 e 90 dias terminando hoje, com o atalho usado marcado (RES-01, AC 2)
Proof: run results | ✔ RES-01 AC2: os atalhos 30 e 90 dias mostram 30 e 90 dias até hoje

**C3** - De e Até válidos mostram o período entre as datas, inclusive, sem atalho marcado (RES-01, AC 3)
Proof: run results | ✔ RES-01 AC3: De e Até válidos mostram o período entre as datas, sem atalho marcado

**C4** - De depois de Até mostra os 7 dias e "A data inicial vem depois da final. Mostrando os últimos 7 dias." (RES-01, AC 4)
Proof: run results | ✔ RES-01 AC4: De depois de Até mostra 7 dias com o aviso

**C5** - Mais de 366 dias mostra 366 dias até a data Até e "O período máximo é de 366 dias. Mostrando os 366 dias até DD/MM/AAAA." (RES-01, AC 5)
Proof: run results | ✔ RES-01 AC5: acima de 366 dias mostra 366 dias até a data Até com o aviso

**C6** - O cartão "Conversas" mostra os contatos com primeira mensagem no período (RES-02, AC 6)
Proof: run results | ✔ RES-02 AC6: o cartão Conversas mostra os contatos com primeira mensagem no período

**C7** - Os cartões "Vendas" e "Valor vendido" mostram a quantidade e a soma das vendas marcadas no período (RES-02, AC 7)
Proof: run results | ✔ RES-02 AC7: os cartões Vendas e Valor vendido mostram a quantidade e a soma do período

**C8** - "Ticket médio" mostra o valor dividido pelas vendas e "Maior venda" mostra a de maior valor (RES-02, AC 8)
Proof: run results | ✔ RES-02 AC8: Ticket médio e Maior venda mostram o valor dividido e a maior venda

**C9** - Sem vendas, "Ticket médio" e "Maior venda" mostram "—" (RES-02, AC 9)
Proof: run results | ✔ RES-02 AC9: sem vendas, Ticket médio e Maior venda mostram traço

**C10** - "Taxa de conversão" mostra os contatos do período marcados Vendeu sobre os contatos do período, com uma casa decimal (RES-02, AC 10)
Proof: run results | ✔ RES-02 AC10: Taxa de conversão mostra os Vendeu do período sobre os contatos, com uma casa decimal

**C11** - Sem conversas, "Taxa de conversão" mostra "—" (RES-02, AC 11)
Proof: run results | ✔ RES-02 AC11: sem conversas, Taxa de conversão mostra traço

**C12** - Até 31 dias, o gráfico traz uma barra de conversas e uma de vendas por dia (RES-03, AC 12)
Proof: run results | ✔ RES-03 AC12: até 31 dias o gráfico traz uma barra de conversas e uma de vendas por dia

**C13** - Acima de 31 dias, o gráfico traz uma barra por semana, de segunda a domingo, cortada nas pontas (RES-03, AC 13)
Proof: run results | ✔ RES-03 AC13: acima de 31 dias o gráfico traz uma barra por semana, cortada nas pontas

**C14** - Cada barra tem um texto acessível como "12/11: 5 conversas" (RES-03, AC 14)
Proof: run results | ✔ RES-03 AC14: cada barra tem texto acessível com a data e a quantidade

**C15** - Sem conversas nem vendas, "Nenhuma conversa nem venda neste período." aparece no lugar do gráfico e dos quadros, e os cartões ficam em zero (RES-02, AC 15)
Proof: run results | ✔ RES-02 AC15: sem conversas nem vendas aparece a mensagem no lugar do gráfico e dos quadros

**C16** - Com contatos do período em aberto, aparece "N contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa." (RES-02, AC 16)
Proof: run results | ✔ RES-02 AC16: contatos do período em aberto geram o aviso de marcação

**C17** - "Por origem" lista só origens com conversas ou vendas, com conversas, vendas e valor, da maior para a menor (RES-04, AC 17)
Proof: run results | ✔ RES-04 AC17: o quadro Por origem lista as origens com conversas ou vendas, da maior para a menor

**C18** - "Por campanha" lista só campanhas de contatos de anúncio com conversas ou vendas, da maior para a menor (RES-04, AC 18)
Proof: run results | ✔ RES-04 AC18: o quadro Por campanha só considera contatos de anúncio e ordena por conversas

**C19** - Com etapas no funil, "Por etapa do funil" lista cada etapa na ordem do funil e "Sem etapa" quando há (RES-04, AC 19)
Proof: run results | ✔ RES-04 AC19: o quadro Por etapa lista as etapas na ordem do funil e Sem etapa quando há

**C20** - Sem etapas no funil, o quadro "Por etapa do funil" não aparece (RES-04, AC 20)
Proof: run results | ✔ RES-04 AC20: loja sem etapas não mostra o quadro Por etapa

**C21** - A tela não mostra gasto, custo, cliques de anúncio, impressões nem retorno, mesmo com gasto sincronizado (RES-05, AC 21)
Proof: run results | ✔ RES-05 AC21: a tela não mostra gasto, custo, cliques de anúncio, impressões nem retorno

**C22** - A tela não mostra nome, telefone nem texto de conversa (RES-05, AC 22)
Proof: run results | ✔ RES-05 AC22: a tela não mostra nome, telefone nem texto de conversa

**C23** - O menu mostra "Resultados" entre "Contatos" e "Funil" e o marca como página atual na tela Resultados (RES-06, Acesso AC 1)
Proof: run results | ✔ RES-06 AC1: o menu mostra Resultados entre Contatos e Funil e o marca na própria tela

**C24** - Duas lojas com vendas diferentes: cada usuário vê só os números da sua (RES-06, Acesso AC 2)
Proof: run results | ✔ RES-06 AC2: cada loja só enxerga os próprios números

**C25** - Sem login, `/painel/resultados` redireciona para `/login` (RES-06, Acesso AC 3)
Proof: run results | ✔ RES-06 AC3: sem login a tela redireciona para o login

**C26** - O administrador que abre `/painel/resultados` vai para a página inicial dele (RES-06, Acesso AC 4)
Proof: run results | ✔ RES-06 AC4: o administrador é redirecionado para a página inicial dele

**C27** - Cada tabela da tela fica dentro de `.table-wrap` (RES-06, Acesso AC 5)
Proof: run results | ✔ RES-06 AC5: cada tabela fica dentro de table-wrap

**C28** - Loja com análise ligada vê os cartões "Conversas atendidas", "Mediana da primeira resposta", "Sem resposta" e "Conversas com follow-up" (RES-07, AC 1)
Proof: run results | ✔ RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento

**C29** - Loja com análise ligada vê a tabela "Tempo da primeira resposta" com as cinco faixas, número e porcentagem (RES-07, AC 2)
Proof: run results | ✔ RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem

**C30** - Loja com análise desligada não vê o bloco "Atendimento" (RES-07, AC 3)
Proof: run results | ✔ RES-07 AC3: loja com análise desligada não vê o bloco Atendimento

**C31** - Com a análise ligada e nenhuma conversa registrada no período, aparece "Nenhuma conversa registrada neste período." (RES-07, AC 4)
Proof: run results | ✔ RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela

**C32** - O atendimento conta o mesmo período e fuso dos outros blocos (RES-07, AC 5)
Proof: run results | ✔ RES-07 AC5: o atendimento conta o mesmo período e fuso dos outros blocos

**C33** - Venda de contato cuja primeira mensagem foi antes do período conta a venda e o valor, e não a conversa (RES-02, borda)
Proof: run results | ✔ RES-02 edge: venda de contato de antes do período conta a venda e não a conversa

**C34** - Venda apagada pelo admin fica fora de vendas e de valor (RES-02, borda)
Proof: run results | ✔ RES-02 edge: venda apagada fica fora de vendas e valor

**C35** - Contato de anúncio sem campanha nem UTM entra em "Anúncio (campanha não identificada)" (RES-04, borda)
Proof: run results | ✔ RES-04 edge: anúncio sem campanha nem UTM vai para Anúncio (campanha não identificada)

**C36** - Atalho desconhecido ou data inválida abrem os 7 dias, sem aviso (RES-01, borda)
Proof: run results | ✔ RES-01 edge: atalho desconhecido ou data inválida abrem os 7 dias sem aviso

**C37** - Loja que nunca recebeu contato mostra os cartões em zero e a mensagem de período vazio (RES-02, borda)
Proof: run results | ✔ RES-02 edge: loja sem contatos mostra zeros e a mensagem de período vazio

**C38** - "Conversas atendidas" conta as conversas do período em que a loja respondeu: o total menos as "Sem resposta" (RES-08, AC 6)
Proof: run results | ✔ RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta

---

## Handoff

**Settled mid-build:** nenhuma resposta nova do usuário. Correção técnica achada na visita: a CSP do app (`style-src 'self'`) bloqueia estilo inline, então o gráfico e a legenda usam classes `.chart*` em `public/app.css` (arquivo fora do `Where` da T6) e um teste impede `style=` na página.
**Dispatched:** none
**Walked:** Resumo: `/painel/resultados` como `loja`, com 40 contatos, gasto sincronizado e atendimento ligado. Em 1280 px e em 390 px (7 e 90 dias) os seis cartões, o gráfico (por dia e por semana), os quadros por origem, campanha e etapa e o bloco Atendimento aparecem, sem rolagem horizontal da página; o quadro de campanhas rola dentro do `.table-wrap` no celular. Acesso: a tela abre pelo menu "Resultados" depois do login de loja; sem login e como admin os redirecionamentos estão provados em teste. Atendimento: loja em "Só horários" vê o bloco; a que está em "Desligado" não, provado em teste.

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3

Phase 1:  T1 → T2 → T3 → T4
Phase 2:  T5 → T6 → T7
Phase 3:  T8 → T9
```

Execução sequencial, uma tarefa por commit. São 9 tarefas, mais de um lote de ~7: o skill exige oferecer sub-agentes antes de começar.
