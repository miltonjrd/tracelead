# Alerta de lead sem resposta Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/unanswered-lead-alert/design.md`
**Status**: Done
**Approved**: 2026-11-28 - user: "Aprovo, execute aqui"
**Build**: `npm run typecheck; npm run build`
**Run unit**: `npx tsx --test --test-reporter=spec test/alert*.test.ts test/results*.test.ts`

---

## Test Coverage Matrix

> Gerada a partir do código e da spec. Guidelines found: none - strong defaults applied (README só traz `npm test`).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Domínio (`lib`, `services`) | unit | Um teste por critério e caso de borda | `test/*.test.ts` | `npm test` |
| Rotas, views e schema | integration | `app.inject`: sucesso, erro e acesso | `test/*.test.ts` | `npm test` |
| JS do navegador | unit | `node:vm` com navegador simulado, um teste por critério | `test/alert*.test.ts` | `npm test` |
| Documentação | none | build | - | build |

## Gate Check Commands

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | Tarefas unit | `npx tsx --test test/alert*.test.ts test/results*.test.ts` |
| Full | Tarefas integration | `npm test` |
| Build | Fim de fase e documentação | `npm run typecheck && npm run build && npm test` |

---

## Execution Plan

### Fase 1: domínio

```
T1 → T3
T2 → T3
T3 → T4
T2 → T5
```

### Fase 2: loja

```
T4 → T6
T6 → T7
T7 → T8
T8 → T9
```

### Fase 3: gestor, Resultados e documentação

```
T5 → T10
T7 → T10
T4 → T11
T11 → T12
T9 → T13
T10 → T13
T12 → T13
```

---

## Task Breakdown

### T1: Vencimento em minutos úteis

**What**: `deadlineAt` soma os minutos úteis no fuso da loja.
**Where**: `src/lib/businessHours.ts`
**Depends on**: None
**Requirement**: ALRT-01

**Done when**:

- [x] Testes de C58, C59 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): compute the business-hours deadline`

---

### T2: Colunas e tabela do alerta

**What**: `clients.alert_minutes` (padrão 30), tabela `lead_wait_dismissals`, a migração gerada por `npm run db:generate` e "Ignorar contato" apagando as dispensas do número.
**Where**: `src/db/schema.ts`
**Depends on**: None
**Requirement**: ALRT-04, ALRT-05

**Done when**:

- [x] README e PRODUCT.md descrevem o alerta, o prazo e seus limites
- [x] Gate full passa

**Tests**: integration
**Gate**: full

**Commit**: `feat(alerts): store the deadline and dismissals`

---

### T3: Esperas estouradas da loja

**What**: `hasAlert`, `waitsOf` e `overdueLeads`.
**Where**: `src/services/waits.ts`
**Depends on**: T1, T2
**Requirement**: ALRT-01

**Done when**:

- [x] Testes de C60, C61 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): find overdue lead waits`

---

### T4: Dispensar uma espera

**What**: `dismissWait`, limitado à última mensagem do lead e isolado por loja.
**Where**: `src/services/waits.ts`
**Depends on**: T3
**Requirement**: ALRT-04

**Done when**:

- [x] Testes de C34, C35, C36 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): dismiss a lead wait`

---

### T5: Prazo no Sistema da loja

**What**: Campo do prazo no formulário de análise, validação no serviço e os avisos de loja sem alerta na tela Sistema (`src/views/admin.ts`, `src/routes/admin.ts`).
**Where**: `src/services/conversations/settings.ts`
**Depends on**: T2
**Requirement**: ALRT-05

**Done when**:

- [x] Testes de C38, C39, C40, C41, C42 escritos com o nome da linha do check e passando
- [x] Gate full passa

**Tests**: integration
**Gate**: full

**Commit**: `feat(alerts): let the admin set the deadline`

---

### T6: Bloco e rotas da loja

**What**: View do bloco (`src/views/alerts.ts`), consulta e dispensa, bloco em Contatos, aviso de WhatsApp desconectado e marca no menu.
**Where**: `src/routes/panel.ts`
**Depends on**: T4
**Requirement**: ALRT-01, ALRT-02, ALRT-04

**Done when**:

- [x] Testes de C1, C2, C3, C4, C5, C6, C7, C8, C9, C10, C11, C12, C13, C17, C18, C19, C33, C37 escritos com o nome da linha do check e passando
- [x] Gate full passa

**Tests**: integration
**Gate**: full

**Commit**: `feat(alerts): show unanswered leads in the panel`

---

### T7: Atualização no navegador

**What**: `createAlerts`: consulta a cada 30 s, troca do bloco e do contador, falha e sessão expirada; servido por `static.ts` e incluído no layout.
**Where**: `public/alerts.js`
**Depends on**: T6
**Requirement**: ALRT-02

**Done when**:

- [x] Testes de C14, C15, C16 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): refresh the panel every 30 seconds`

---

### T8: Som e notificação

**What**: Ativação, preferências por navegador, aviso único entre abas, agrupamento, som e notificação.
**Where**: `public/alerts.js`
**Depends on**: T7
**Requirement**: ALRT-03

**Done when**:

- [x] Testes de C20, C21, C22, C23, C24, C25, C26, C27, C28, C29, C31, C32 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): sound and desktop notification`

---

### T9: Clique na notificação

**What**: `notificationclick` foca ou abre o `/painel`.
**Where**: `public/sw.js`
**Depends on**: T8
**Requirement**: ALRT-03

**Done when**:

- [x] Testes de C30 escritos com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(alerts): open the panel from a notification`

---

### T10: Página do gestor

**What**: Rotas, página agrupada por loja e link com contador no menu do admin, sem som.
**Where**: `src/routes/admin.ts`
**Depends on**: T5, T7
**Requirement**: ALRT-05

**Done when**:

- [x] Testes de C43, C44, C45, C46, C47, C48, C49 escritos com o nome da linha do check e passando
- [x] Gate full passa

**Tests**: integration
**Gate**: full

**Commit**: `feat(alerts): list overdue waits for the admin`

---

### T11: Números do dia

**What**: `countOverdueWaits`, "não comprou" do período e os atalhos `hoje` e `ontem` no serviço de Resultados (`src/services/results.ts`).
**Where**: `src/services/waits.ts`
**Depends on**: T4
**Requirement**: ALRT-06

**Done when**:

- [x] Testes de C54, C55, C56 escritos (C52 e C53 falam do cartão e são provados na tela, em T12) com o nome da linha do check e passando
- [x] Gate quick passa

**Tests**: unit
**Gate**: quick

**Commit**: `feat(results): count overdue waits and lost leads`

---

### T12: Tela Resultados

**What**: Atalhos "Hoje" e "Ontem" e os dois cartões novos (`src/routes/panel.ts`).
**Where**: `src/views/results.ts`
**Depends on**: T11
**Requirement**: ALRT-06

**Done when**:

- [x] Testes de C50, C51, C52, C53, C57 escritos com o nome da linha do check e passando
- [x] Gate full passa

**Tests**: integration
**Gate**: full

**Commit**: `feat(results): add today, yesterday and the new cards`

---

### T13: README

**What**: Documentar o alerta, o prazo, a exigência de HTTPS e da aba aberta e o limite de abas em segundo plano; citar o alerta no `PRODUCT.md`.
**Where**: `README.md`
**Depends on**: T9, T10, T12
**Requirement**: ALRT-01, ALRT-03

**Done when**:

- [x] README e PRODUCT.md descrevem o alerta, o prazo e seus limites
- [x] Gate build passa

**Tests**: none
**Gate**: build

**Commit**: `docs: describe the unanswered lead alert`

---

## Checks

**C1** - O bloco mostra o lead em aberto com espera estourada, com nome ou telefone e o tempo corrido desde o começo da espera (ALRT-01, AC 1)
Proof: run unit | ✔ ALRT C1: o bloco mostra o lead em aberto com espera estourada, com nome ou telefone e o tempo corrido desde o começo da espera

**C2** - Com menos minutos úteis que o prazo o lead fica fora (ALRT-01, AC 2)
Proof: run unit | ✔ ALRT C2: com menos minutos úteis que o prazo o lead fica fora

**C3** - Com prazo 30 e fechamento às 18:00, mensagem às 17:50 estoura aos 20 minutos do dia aberto seguinte (ALRT-01, AC 3)
Proof: run unit | ✔ ALRT C3: com prazo 30 e fechamento às 18:00, mensagem às 17:50 estoura aos 20 minutos do dia aberto seguinte

**C4** - Mensagens seguidas do lead mantêm o começo da espera na primeira (ALRT-01, AC 4)
Proof: run unit | ✔ ALRT C4: mensagens seguidas do lead mantêm o começo da espera na primeira

**C5** - A resposta da loja tira o lead do bloco (ALRT-01, AC 5)
Proof: run unit | ✔ ALRT C5: a resposta da loja tira o lead do bloco

**C6** - Marcar Vendeu ou Não comprou tira o lead do bloco (ALRT-01, AC 6)
Proof: run unit | ✔ ALRT C6: marcar Vendeu ou Não comprou tira o lead do bloco

**C7** - Reabrir um contato com espera estourada sem resposta o traz de volta (ALRT-01, AC 7)
Proof: run unit | ✔ ALRT C7: reabrir um contato com espera estourada sem resposta o traz de volta

**C8** - 7 dias depois da última mensagem do lead ele sai (ALRT-01, AC 8)
Proof: run unit | ✔ ALRT C8: 7 dias depois da última mensagem do lead ele sai

**C9** - Número limpo ou ignorado fica fora (ALRT-01, AC 9)
Proof: run unit | ✔ ALRT C9: número limpo ou ignorado fica fora

**C10** - Loja Desligado, Cloud API ou inativa não tem bloco, contador nem controles (ALRT-01, AC 10)
Proof: run unit | ✔ ALRT C10: loja Desligado, Cloud API ou inativa não tem bloco, contador nem controles

**C11** - O bloco vai da espera mais antiga para a mais nova (ALRT-01, AC 11)
Proof: run unit | ✔ ALRT C11: o bloco vai da espera mais antiga para a mais nova

**C12** - Sem espera estourada não há bloco nem contador (ALRT-01, AC 12)
Proof: run unit | ✔ ALRT C12: sem espera estourada não há bloco nem contador

**C13** - O item Contatos mostra a quantidade em todas as páginas do painel (ALRT-02, AC 13)
Proof: run unit | ✔ ALRT C13: o item Contatos mostra a quantidade em todas as páginas do painel

**C14** - A página consulta a cada 30 s e troca bloco e contador sem recarregar nem tocar nos campos (ALRT-02, AC 14)
Proof: run unit | ✔ ALRT C14: a página consulta a cada 30 s e troca bloco e contador sem recarregar nem tocar nos campos

**C15** - Consulta que falha mantém bloco e contador e a seguinte volta a tentar (ALRT-02, AC 15)
Proof: run unit | ✔ ALRT C15: consulta que falha mantém bloco e contador e a seguinte volta a tentar

**C16** - Sessão expirada leva a página para /login (ALRT-02, AC 16)
Proof: run unit | ✔ ALRT C16: sessão expirada leva a página para /login

**C17** - WhatsApp não conectado mostra o aviso de lista desatualizada (ALRT-02, AC 17)
Proof: run unit | ✔ ALRT C17: WhatsApp não conectado mostra o aviso de lista desatualizada

**C18** - Cada loja vê só as próprias esperas (ALRT-01, AC 18)
Proof: run unit | ✔ ALRT C18: cada loja vê só as próprias esperas

**C19** - Bloco e consulta não trazem texto nem áudio de conversa (ALRT-01, AC 19)
Proof: run unit | ✔ ALRT C19: bloco e consulta não trazem texto nem áudio de conversa

**C20** - Sem ativação há o botão Ativar alertas e nada toca nem notifica (ALRT-03, AC 1)
Proof: run unit | ✔ ALRT C20: sem ativação há o botão Ativar alertas e nada toca nem notifica

**C21** - Ativar alertas pede a permissão, liga som e notificação e toca uma vez (ALRT-03, AC 2)
Proof: run unit | ✔ ALRT C21: Ativar alertas pede a permissão, liga som e notificação e toca uma vez

**C22** - Permissão negada ou ausente mantém o som e mostra o texto de notificações bloqueadas (ALRT-03, AC 3)
Proof: run unit | ✔ ALRT C22: permissão negada ou ausente mantém o som e mostra o texto de notificações bloqueadas

**C23** - Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar (ALRT-03, AC 4)
Proof: run unit | ✔ ALRT C23: Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar

**C24** - Espera nova estourada toca o som ligado e mostra a notificação ligada e permitida, também com a página escondida (ALRT-03, AC 5)
Proof: run unit | ✔ ALRT C24: espera nova estourada toca o som ligado e mostra a notificação ligada e permitida, também com a página escondida

**C25** - Cada espera avisa uma vez por navegador, mesmo depois de recarregar (ALRT-03, AC 6)
Proof: run unit | ✔ ALRT C25: cada espera avisa uma vez por navegador, mesmo depois de recarregar

**C26** - Duas abas dão um só som e uma só notificação (ALRT-03, AC 7)
Proof: run unit | ✔ ALRT C26: duas abas dão um só som e uma só notificação

**C27** - Nova espera depois de uma resposta avisa de novo (ALRT-03, AC 8)
Proof: run unit | ✔ ALRT C27: nova espera depois de uma resposta avisa de novo

**C28** - Uma espera nova usa o título "Lead sem resposta" e o corpo "<nome ou telefone> espera há <tempo>" (ALRT-03, AC 9)
Proof: run unit | ✔ ALRT C28: uma espera nova usa o título "Lead sem resposta" e o corpo "<nome ou telefone> espera há <tempo>"

**C29** - Duas ou mais esperas novas tocam uma vez e mostram "<N> leads sem resposta" (ALRT-03, AC 10)
Proof: run unit | ✔ ALRT C29: duas ou mais esperas novas tocam uma vez e mostram "<N> leads sem resposta"

**C30** - Clicar na notificação foca ou abre o TraceLead em Contatos (ALRT-03, AC 11)
Proof: run unit | ✔ ALRT C30: clicar na notificação foca ou abre o TraceLead em Contatos

**C31** - Som bloqueado mostra "Toque na tela para liberar o som dos alertas." até o toque (ALRT-03, AC 12)
Proof: run unit | ✔ ALRT C31: som bloqueado mostra "Toque na tela para liberar o som dos alertas." até o toque

**C32** - Com o WhatsApp não conectado não há som nem notificação, e a espera avisa depois de reconectar (ALRT-03, AC 13)
Proof: run unit | ✔ ALRT C32: com o WhatsApp não conectado não há som nem notificação, e a espera avisa depois de reconectar

**C33** - Não precisa responder tira o lead e atualiza o contador sem mudar status, funil, vendas nem exportações (ALRT-04, AC 1)
Proof: run unit | ✔ ALRT C33: Não precisa responder tira o lead e atualiza o contador sem mudar status, funil, vendas nem exportações

**C34** - Mensagem nova de um dispensado começa uma espera nova nela (ALRT-04, AC 2)
Proof: run unit | ✔ ALRT C34: mensagem nova de um dispensado começa uma espera nova nela

**C35** - A dispensa vale só até a mensagem que a tela mostrava (ALRT-04, AC 3)
Proof: run unit | ✔ ALRT C35: a dispensa vale só até a mensagem que a tela mostrava

**C36** - Dispensa repetida não dá erro e grava uma linha (ALRT-04, AC 4)
Proof: run unit | ✔ ALRT C36: dispensa repetida não dá erro e grava uma linha

**C37** - Contato de outra loja ou inexistente responde 404 sem gravar (ALRT-04, AC 5)
Proof: run unit | ✔ ALRT C37: contato de outra loja ou inexistente responde 404 sem gravar

**C38** - O prazo é 30 para toda loja não alterada (ALRT-05, AC 1)
Proof: run unit | ✔ ALRT C38: o prazo é 30 para toda loja não alterada

**C39** - Prazo inteiro de 5 a 480 salvo vale na consulta seguinte (ALRT-05, AC 2)
Proof: run unit | ✔ ALRT C39: prazo inteiro de 5 a 480 salvo vale na consulta seguinte

**C40** - Prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada (ALRT-05, AC 3)
Proof: run unit | ✔ ALRT C40: prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada

**C41** - Loja Desligado mostra em Sistema que não há alerta e como ligar (ALRT-05, AC 4)
Proof: run unit | ✔ ALRT C41: loja Desligado mostra em Sistema que não há alerta e como ligar

**C42** - Loja Cloud API mostra em Sistema que não há alerta nesse modo (ALRT-05, AC 5)
Proof: run unit | ✔ ALRT C42: loja Cloud API mostra em Sistema que não há alerta nesse modo

**C43** - A página Sem resposta agrupa por loja as esperas pelas regras do bloco da loja (ALRT-05, AC 6)
Proof: run unit | ✔ ALRT C43: a página Sem resposta agrupa por loja as esperas pelas regras do bloco da loja

**C44** - A página lista as lojas ativas sem alerta e o motivo (ALRT-05, AC 7)
Proof: run unit | ✔ ALRT C44: a página lista as lojas ativas sem alerta e o motivo

**C45** - As páginas do admin com menu têm o acesso com o total, atualizado a cada 30 s (ALRT-05, AC 8)
Proof: run unit | ✔ ALRT C45: as páginas do admin com menu têm o acesso com o total, atualizado a cada 30 s

**C46** - Sem espera a página mostra "Nenhum lead sem resposta acima do prazo." (ALRT-05, AC 9)
Proof: run unit | ✔ ALRT C46: sem espera a página mostra "Nenhum lead sem resposta acima do prazo."

**C47** - Loja com WhatsApp desconectado leva o aviso junto do nome (ALRT-05, AC 10)
Proof: run unit | ✔ ALRT C47: loja com WhatsApp desconectado leva o aviso junto do nome

**C48** - No admin não há som, pedido de permissão nem notificação (ALRT-05, AC 11)
Proof: run unit | ✔ ALRT C48: no admin não há som, pedido de permissão nem notificação

**C49** - Quem não é admin não acessa a página nem a consulta (ALRT-05, AC 12)
Proof: run unit | ✔ ALRT C49: quem não é admin não acessa a página nem a consulta

**C50** - Hoje mostra o dia atual no fuso da loja com o atalho marcado (ALRT-06, AC 1)
Proof: run unit | ✔ ALRT C50: Hoje mostra o dia atual no fuso da loja com o atalho marcado

**C51** - Ontem mostra o dia anterior com o atalho marcado (ALRT-06, AC 2)
Proof: run unit | ✔ ALRT C51: Ontem mostra o dia anterior com o atalho marcado

**C52** - O cartão Não comprou conta os contatos hoje Não comprou marcados no período (ALRT-06, AC 3)
Proof: run unit | ✔ ALRT C52: o cartão Não comprou conta os contatos hoje Não comprou marcados no período

**C53** - Esperas acima do prazo conta as que estouraram no período, mesmo respondidas depois, só em loja com alerta (ALRT-06, AC 4)
Proof: run unit | ✔ ALRT C53: Esperas acima do prazo conta as que estouraram no período, mesmo respondidas depois, só em loja com alerta

**C54** - Espera dispensada não conta (ALRT-06, AC 5)
Proof: run unit | ✔ ALRT C54: espera dispensada não conta

**C55** - Contato já marcado quando o prazo venceria não conta (ALRT-06, AC 6)
Proof: run unit | ✔ ALRT C55: contato já marcado quando o prazo venceria não conta

**C56** - Conversa limpa com espera sem resposta não conta (ALRT-06, AC 7)
Proof: run unit | ✔ ALRT C56: conversa limpa com espera sem resposta não conta

**C57** - Período sem conversa nova mas com espera estourada mostra os cartões de Atendimento (ALRT-06, AC 8)
Proof: run unit | ✔ ALRT C57: período sem conversa nova mas com espera estourada mostra os cartões de Atendimento

**C58** - Com os sete dias fechados nenhuma espera estoura (ALRT-01, edge 1)
Proof: run unit | ✔ ALRT C58: com os sete dias fechados nenhuma espera estoura

**C59** - Mensagem fora do horário começa a somar na abertura seguinte (ALRT-01, edge 2)
Proof: run unit | ✔ ALRT C59: mensagem fora do horário começa a somar na abertura seguinte

**C60** - Contato sem conversa registrada fica fora (ALRT-01, edge 3)
Proof: run unit | ✔ ALRT C60: contato sem conversa registrada fica fora

**C61** - Conversa sem nenhuma resposta começa a espera na primeira mensagem do lead (ALRT-01, edge 4)
Proof: run unit | ✔ ALRT C61: conversa sem nenhuma resposta começa a espera na primeira mensagem do lead

---

## Handoff

**Settled mid-build:** execução inline, sem batch workers - user: "Aprovo, execute aqui"; trocar `ontem` por `anteontem` no exemplo de atalho desconhecido de dois testes antigos - user: "sim" (à pergunta "Posso fazer essa troca e continuar?")
**Dispatched:** Verifier em HEAD bcff016 (sem sub-agente de telas: nenhum critério cita captura)
**Walked:** Chromium headless 1280x800, app real em banco descartável no scratchpad (não em data/tracker.db), WhatsApp simulado como conectado; login loja e admin. Lista: só o lead de 45 min aparece, o de 10 min não; contador 1. Ativar alertas: som uma vez, depois um aviso para a espera já estourada (notificação "Marina Souza espera há 45 min"). Lead novo apareceu em 31 s com som e notificação, sem apagar a busca; recarregar não avisou de novo. Resposta da loja e "Não precisa responder" tiraram os leads. Resultados "Hoje": Esperas acima do prazo 2, Não comprou 0. 360 px sem rolagem lateral; aviso de som bloqueado visível sem toque. Admin: lista por loja e contador, permissão continua default; prazo 60 salvo e a lista esvazia. Console sem erros. Não conferido: som audível, notificação no Windows e clique nela (headless).
