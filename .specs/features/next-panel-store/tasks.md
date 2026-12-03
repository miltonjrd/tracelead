# Resultados, Funil e WhatsApp no Next Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/next-panel-store/design.md`
**Status**: Approved
**Approved**: 2026-12-02 - user: "Executa em sub agentes"
**Build**: `npm run typecheck; npm run build; npm run web:build`
**Run unit**: `npx tsx --test --test-reporter=spec test/*.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/*.test.ts`

Cada teste leva no nome o id do critério (`NPS-03 AC8:`), que é a linha que a prova lê.

---

## Test Coverage Matrix

> Gerada do código e da spec. Diretrizes: `CLAUDE.md` (cada tarefa roda só os testes afetados; a suíte inteira no fim da feature).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Serviços, Fastify e funções puras de `web/lib` | integration | 1:1 com os critérios e casos de borda | `test/*.test.ts` | `npx tsx --test test/<arquivo>.test.ts` |
| Rotas, proxy, telas do Next e Caddy | e2e | Caminho feliz, borda e erro | `test/web/*.test.ts` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts` |

## Gate Check Commands

> Conforme `CLAUDE.md`: só os testes afetados pela tarefa (os escritos ou alterados e os que usam o código alterado).

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas com teste em `test/` | `npm run typecheck && npx tsx --test <arquivos afetados>` |
| Full | Tarefas com teste em `test/web/` | `npm run typecheck && npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 <arquivos afetados>` |
| Build | Fim da feature | `npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web` |

---

## Execution Plan

Fases em ordem; dentro de cada uma, as tarefas rodam em sequência.

### Phase 1: Serviços

```
T1 → T2 → T3
```

### Phase 2: Resultados

```
T3 → T4 → T5 → T6 → T7 → T8 → T9
```

### Phase 3: Funil

```
T9 → T10 → T11 → T12 → T13
```

### Phase 4: WhatsApp

```
T13 → T14 → T15
```

### Phase 5: Pendências e fechamento

```
T15 → T16 → T17 → T18 → T19
```

---

## Task Breakdown

### T1: Criar e renomear etapa sem duplicata concorrente

**Status**: Done
**What**: Criar e renomear etapa sem duplicata concorrente
**Where**: `src/services/funnel.ts`
**Depends on**: None
**Requirement**: NPS-03

**Done when**:

- [x] Conferência de nome e limite e a inserção na mesma transação `IMMEDIATE`; o modelo sugerido também
- [x] Teste com criações simultâneas do mesmo nome termina com uma etapa
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `fix(funnel): create stages inside one write transaction`

---

### T2: Recusar a segunda venda

**Status**: Done
**What**: Recusar a segunda venda
**Where**: `src/services/panel.ts`
**Depends on**: T1
**Requirement**: NPS-05

**Done when**:

- [x] `markSold` lança “Esse contato já foi marcado como vendido.” e mantém só a venda gravada
- [x] 100 chamadas simultâneas terminam com uma venda e 99 recusas
- [x] A rota de venda responde 422 com `jaVendido: true`
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `fix(panel): refuse a second sale for a sold contact`

---

### T3: Dados de Resultados no serviço

**Status**: Done
**What**: Dados de Resultados no serviço
**Where**: `src/services/resultsDto.ts`
**Depends on**: T2
**Requirement**: NPS-01

**Done when**:

- [x] `loadResults` devolve período, cartões, gráfico, quebras, atendimento e esperas
- [x] Os casos de `client-results` cobertos em `test/resultsView.test.ts` passam contra o serviço
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(results): build the results screen data in a service`

---

### T4: Rota JSON de Resultados

**Status**: Done
**What**: Rota JSON de Resultados
**Where**: `web/app/painel/api/resultados/route.ts`
**Depends on**: T3
**Requirement**: NPS-01

**Done when**:

- [x] Só a loja da sessão; 401 em JSON; `Cache-Control: no-store`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): serve the results data as json`

---

### T5: Memória do período

**Status**: Done
**What**: Memória do período
**Where**: `web/lib/period.ts`
**Depends on**: T4
**Requirement**: NPS-02

**Done when**:

- [x] Atalho guardado como atalho, datas como datas, período com aviso não guardado, valor inválido ignorado
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(web): encode the remembered period`

---

### T6: Tela Resultados

**Status**: Done
**What**: Tela Resultados
**Where**: `web/app/painel/resultados/page.tsx`
**Depends on**: T5
**Requirement**: NPS-01

**Done when**:

- [x] Primeira leitura no HTML, com o conteúdo de `.specs/features/next-panel-store/captures/resultados-desktop.png` e `.specs/features/next-panel-store/captures/resultados-mobile.png`
- [x] Estados vazios, avisos e privacidade de `client-results`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add the results screen`

---

### T7: Troca de período sem recarregar

**Status**: Done
**What**: Troca de período sem recarregar
**Where**: `web/app/painel/resultados/results-view.tsx`
**Depends on**: T6
**Requirement**: NPS-01

**Done when**:

- [x] Atalhos e "Ver" trocam no lugar e mudam o endereço; voltar e avançar funcionam
- [x] Falha repete a cada 5 s; escolha nova abandona a anterior; 401 leva ao login
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): change the results period without reloading`

---

### T8: Reabrir o período lembrado

**Status**: Done
**What**: Reabrir o período lembrado
**Where**: `web/proxy.ts`
**Depends on**: T7
**Requirement**: NPS-02

**Done when**:

- [x] Cookie por loja gravado pela tela e aplicado quando o endereço vem sem parâmetros
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): reopen the remembered results period`

---

### T9: Trocar a rota de Resultados

**Status**: Done
**What**: Trocar a rota de Resultados
**Where**: `Caddyfile`
**Depends on**: T8
**Requirement**: NPS-06

**Done when**:

- [x] `Caddyfile`, `Caddyfile.spike` e `NEXT_PATHS` mandam `/painel/resultados` ao Next
- [x] Rota e view do Fastify removidas no mesmo commit; Fastify responde 404
- [x] Testes que usavam a tela do Fastify passam a conferir o serviço ou o Next, sem apagar afirmação
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(caddy): move the results screen to next`

---

### T10: Rotas JSON do Funil

**Status**: Done
**What**: Rotas JSON do Funil
**Where**: `web/app/painel/api/funil/[[...acao]]/route.ts`
**Depends on**: T9
**Requirement**: NPS-03

**Done when**:

- [x] Leitura, criação, modelo, renomear, subir, descer e excluir pelos serviços
- [x] `guardWrite`, 401, 422 com a mensagem e etapa de outra loja recusada
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add the funnel api`

---

### T11: Tela Funil

**Status**: Done
**What**: Tela Funil
**Where**: `web/app/painel/funil/page.tsx`
**Depends on**: T10
**Requirement**: NPS-03

**Done when**:

- [x] Lista e estado vazio com o conteúdo de `.specs/features/next-panel-store/captures/funil-desktop.png`, `.specs/features/next-panel-store/captures/funil-mobile.png`, `.specs/features/next-panel-store/captures/funil-vazio-desktop.png` e `.specs/features/next-panel-store/captures/funil-vazio-mobile.png`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add the funnel screen`

---

### T12: Ações do Funil sem recarregar

**Status**: Done
**What**: Ações do Funil sem recarregar
**Where**: `web/app/painel/funil/funnel-view.tsx`
**Depends on**: T11
**Requirement**: NPS-03

**Done when**:

- [x] Cada critério de NPS-03 no navegador, com texto digitado preservado e controles desabilitados durante a ação
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): run funnel actions without reloading`

---

### T13: Trocar a rota do Funil

**Status**: Done
**What**: Trocar a rota do Funil
**Where**: `Caddyfile`
**Depends on**: T12
**Requirement**: NPS-06

**Done when**:

- [x] Caddy e `NEXT_PATHS` mandam `/painel/funil` ao Next; rotas e view do Fastify saem no mesmo commit
- [x] Testes movidos sem apagar afirmação
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(caddy): move the funnel screen to next`

---

### T14: Corpo da tela de WhatsApp

**Status**: Done
**What**: Corpo da tela de WhatsApp
**Where**: `web/app/painel/whatsapp/status.tsx`
**Depends on**: T13
**Requirement**: NPS-04

**Done when**:

- [x] Cartão, selos, botões e QR com as classes de hoje, como em `.specs/features/next-panel-store/captures/whatsapp-conectado-desktop.png`, `.specs/features/next-panel-store/captures/whatsapp-conectado-mobile.png`, `.specs/features/next-panel-store/captures/whatsapp-desconectado-desktop.png`, `.specs/features/next-panel-store/captures/whatsapp-desconectado-mobile.png`, `.specs/features/next-panel-store/captures/whatsapp-qr-desktop.png` e `.specs/features/next-panel-store/captures/whatsapp-qr-mobile.png`
- [x] Todos os estados de NPS-04 com os textos de hoje
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): style the whatsapp screen`

---

### T15: Remover o painel da loja do Fastify

**Status**: Done
**What**: Remover o painel da loja do Fastify
**Where**: `src/routes/panel.ts`
**Depends on**: T14
**Requirement**: NPS-06

**Done when**:

- [x] Rotas `/painel/whatsapp*`, `panelNav` e o corpo de `views/whatsapp.ts` removidos; `healthNote` e `/painel/sem-resposta` ficam
- [x] O teste do menu confere o menu do Next nas quatro telas
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `refactor(panel): drop the last store screens from fastify`

---

### T16: Origem Site na janela

**Status**: Done
**What**: Origem Site na janela
**Where**: `web/app/painel/origin-dialog.tsx`
**Depends on**: T15
**Requirement**: NPS-05

**Done when**:

- [x] "Anúncio" aparece selecionado e desabilitado; escolher "Site" grava
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `fix(web): let a contact from an ad be set to site`

---

### T17: Segunda venda na tela

**Status**: Done
**What**: Segunda venda na tela
**Where**: `web/app/painel/use-contacts.ts`
**Depends on**: T16
**Requirement**: NPS-05

**Done when**:

- [x] Janela fecha, mensagem no aviso sem "Desfazer", lista relida
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `fix(web): show a refused second sale`

---

### T18: Aviso de novos sem recarregar

**Status**: Done
**What**: Aviso de novos sem recarregar
**Where**: `web/app/painel/new-contacts-notice.tsx`
**Depends on**: T17
**Requirement**: NPS-05

**Done when**:

- [x] Página 1 com os filtros, endereço atualizado, sem recarregar; falha mantém lista e aviso
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): show new contacts in place`

---

### T19: Provas de acesso e segurança das telas

**Status**: Done
**What**: Provas de acesso e segurança das telas
**Where**: `test/web/security.test.ts`
**Depends on**: T18
**Requirement**: NPS-06

**Done when**:

- [x] Sem sessão, admin, senha pendente, CSP com zero violações, menu e alertas nas três telas
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `test(web): prove access and csp on the store screens`

---

## Checks

**C1** - WHEN uma loja que registra conversas abre `/painel/resultados` com dados no período numa janela de 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/resultados-desktop.png` (NPS-01, AC 1)
Proof: browser captures/resultados-desktop.running.png

**C2** - WHEN a mesma loja abre a tela numa janela de 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/resultados-mobile.png` (NPS-01, AC 2)
Proof: browser captures/resultados-mobile.running.png

**C3** - The Next SHALL obter o período, os números, o gráfico, as quebras, o atendimento e as esperas acima do prazo pelas funções de `src/services`, sem repetir essas regras no código do Next (NPS-01, AC 3)
Proof: run web | ✔ NPS-01 AC3:

**C4** - The tela Resultados SHALL cumprir no Next os critérios de `.specs/features/client-results/spec.md`: período, cartões, gráfico, quebras, atendimento, avisos, estados vazios e privacidade (NPS-01, AC 4)
Proof: run web | ✔ NPS-01 AC4:

**C5** - WHEN a loja usa Hoje, Ontem, 7 dias, 30 dias, 90 dias ou "Ver" THEN o Next SHALL atualizar cartões, gráfico, quadros, atendimento, datas e atalho marcado sem recarregar a página (NPS-01, AC 5)
Proof: run web | ✔ NPS-01 AC5:

**C6** - WHEN o novo período é mostrado THEN o Next SHALL pôr no endereço `atalho` ou `de` e `ate` desse período (NPS-01, AC 6)
Proof: run web | ✔ NPS-01 AC6:

**C7** - WHEN a loja usa o voltar ou o avançar do navegador entre períodos THEN o Next SHALL mostrar o período do endereço (NPS-01, AC 7)
Proof: run web | ✔ NPS-01 AC7:

**C8** - IF a leitura do novo período falha por rede ou erro do servidor THEN o Next SHALL manter números, atalho marcado e endereço anteriores, sem mensagem, e SHALL repetir a leitura a cada 5 segundos até conseguir (NPS-01, AC 8)
Proof: run web | ✔ NPS-01 AC8:

**C9** - WHEN a loja escolhe outro período enquanto uma leitura está pendente ou falhando THEN o Next SHALL abandonar a anterior e mostrar só o último escolhido (NPS-01, AC 9)
Proof: run web | ✔ NPS-01 AC9:

**C10** - IF a sessão não vale mais na leitura de um período THEN o Next SHALL mandar para `/login` (NPS-01, AC 10)
Proof: run web | ✔ NPS-01 AC10:

**C11** - WHEN a loja vê um período sem aviso de data invertida ou de limite THEN o Next SHALL guardá-lo num cookie do navegador, um por loja: o atalho quando foi usado um atalho, as datas quando foi usado "Ver" (NPS-02, AC 1)
Proof: run web | ✔ NPS-02 AC1:

**C12** - WHEN a loja abre `/painel/resultados` sem parâmetros e o navegador guardou um atalho THEN o Next SHALL aplicar esse atalho contado a partir de hoje no fuso da loja e SHALL pô-lo no endereço (NPS-02, AC 2)
Proof: run web | ✔ NPS-02 AC2:

**C13** - WHEN a loja abre `/painel/resultados` sem parâmetros e o navegador guardou datas THEN o Next SHALL mostrar as mesmas datas e SHALL pô-las no endereço (NPS-02, AC 3)
Proof: run web | ✔ NPS-02 AC3:

**C14** - WHEN o endereço traz período THEN o Next SHALL usar o do endereço e ignorar o guardado (NPS-02, AC 4)
Proof: run web | ✔ NPS-02 AC4:

**C15** - IF o valor guardado é inválido ou o navegador bloqueia cookies THEN o Next SHALL mostrar os últimos 7 dias, sem erro (NPS-02, AC 5)
Proof: run web | ✔ NPS-02 AC5:

**C16** - WHEN outra loja entra no mesmo navegador THEN o Next SHALL NOT aplicar o período guardado pela primeira (NPS-02, AC 6)
Proof: run web | ✔ NPS-02 AC6:

**C17** - WHEN uma loja com etapas abre `/painel/funil` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-desktop.png` (NPS-03, AC 1)
Proof: browser captures/funil-desktop.running.png

**C18** - WHEN a mesma loja abre a tela a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-mobile.png` (NPS-03, AC 2)
Proof: browser captures/funil-mobile.running.png

**C19** - WHILE a loja não tem etapas, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-vazio-desktop.png` (NPS-03, AC 3)
Proof: browser captures/funil-vazio-desktop.running.png

**C20** - WHILE a loja não tem etapas, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-vazio-mobile.png` (NPS-03, AC 4)
Proof: browser captures/funil-vazio-mobile.running.png

**C21** - WHEN a loja usa "Adicionar" com um nome válido THEN o Next SHALL criar a etapa no fim da lista, esvaziar o campo e mostrar “Etapa “<nome>” criada.” sem recarregar (NPS-03, AC 5)
Proof: run web | ✔ NPS-03 AC5:

**C22** - WHEN a loja usa "Salvar" numa etapa THEN o Next SHALL renomeá-la e mostrar “Etapa renomeada.” sem recarregar (NPS-03, AC 6)
Proof: run web | ✔ NPS-03 AC6:

**C23** - WHEN a loja usa a seta para cima ou para baixo THEN o Next SHALL trocar a etapa com a vizinha sem recarregar (NPS-03, AC 7)
Proof: run web | ✔ NPS-03 AC7:

**C24** - WHEN a loja usa "Excluir" THEN o Next SHALL pedir a confirmação do navegador com o texto da tela de hoje, com a contagem de contatos quando houver (NPS-03, AC 8)
Proof: run web | ✔ NPS-03 AC8:

**C25** - WHEN a loja confirma a exclusão THEN o Next SHALL excluir a etapa e mostrar “Etapa excluída.”, com “N contatos ficaram sem etapa.” (ou “1 contato ficou sem etapa.”) quando houver (NPS-03, AC 9)
Proof: run web | ✔ NPS-03 AC9:

**C26** - IF a loja cancela a confirmação THEN o Next SHALL NOT excluir a etapa (NPS-03, AC 10)
Proof: run web | ✔ NPS-03 AC10:

**C27** - WHEN a loja usa "Usar modelo sugerido" THEN o Next SHALL criar as etapas do modelo e mostrar “Modelo criado. Renomeie, reordene ou exclua as etapas como quiser.” (NPS-03, AC 11)
Proof: run web | ✔ NPS-03 AC11:

**C28** - WHEN a loja usa o número de contatos de uma etapa THEN o Next SHALL abrir Contatos filtrado por essa etapa (NPS-03, AC 12)
Proof: run web | ✔ NPS-03 AC12:

**C29** - WHILE a loja tem 20 etapas o Next SHALL manter o campo "Nova etapa" e "Adicionar" desabilitados (NPS-03, AC 13)
Proof: run web | ✔ NPS-03 AC13:

**C30** - IF o nome é vazio, passa de 40 letras ou repete outra etapa THEN o Next SHALL mostrar a mensagem que o serviço dá hoje, junto do formulário ou da etapa, mantendo o texto digitado e sem gravar (NPS-03, AC 14)
Proof: run web | ✔ NPS-03 AC14:

**C31** - WHEN uma ação termina THEN o Next SHALL manter o texto digitado e não salvo nos campos das outras etapas (NPS-03, AC 15)
Proof: run web | ✔ NPS-03 AC15:

**C32** - WHILE uma ação do funil está em andamento o Next SHALL manter desabilitados os controles de ação do funil (NPS-03, AC 16)
Proof: run web | ✔ NPS-03 AC16:

**C33** - IF uma ação falha por rede ou erro do servidor THEN o Next SHALL manter a lista como está e mostrar “Não deu para salvar. Confira a conexão e toque de novo.” (NPS-03, AC 17)
Proof: run web | ✔ NPS-03 AC17:

**C34** - IF a etapa da ação não existe mais ou é de outra loja THEN o sistema SHALL recusar com “Etapa não encontrada.” sem alterar dados, e o Next SHALL reler a lista (NPS-03, AC 18)
Proof: run web | ✔ NPS-03 AC18:

**C35** - IF dois pedidos simultâneos criam etapa com o mesmo nome THEN o sistema SHALL criar uma só (NPS-03, AC 19)
Proof: run unit | ✔ NPS-03 AC19:

**C36** - WHEN uma ação termina THEN o Next SHALL reler as etapas e as contagens do servidor (NPS-03, AC 20)
Proof: run web | ✔ NPS-03 AC20:

**C37** - WHILE o WhatsApp está conectado, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-conectado-desktop.png` (NPS-04, AC 1)
Proof: browser captures/whatsapp-conectado-desktop.running.png

**C38** - WHILE o WhatsApp está conectado, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-conectado-mobile.png` (NPS-04, AC 2)
Proof: browser captures/whatsapp-conectado-mobile.running.png

**C39** - WHILE o WhatsApp está desconectado, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-desconectado-desktop.png` (NPS-04, AC 3)
Proof: browser captures/whatsapp-desconectado-desktop.running.png

**C40** - WHILE o WhatsApp está desconectado, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-desconectado-mobile.png` (NPS-04, AC 4)
Proof: browser captures/whatsapp-desconectado-mobile.running.png

**C41** - WHEN a loja usa "Conectar WhatsApp" e o QR chega, numa janela de 1280 px, THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-qr-desktop.png` (NPS-04, AC 5)
Proof: browser captures/whatsapp-qr-desktop.running.png

**C42** - WHEN o QR chega numa janela de 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-qr-mobile.png` (NPS-04, AC 6)
Proof: browser captures/whatsapp-qr-mobile.running.png

**C43** - The Next SHALL mostrar os estados conectando, reconectando, QR expirado, desconectado por logout, aberto em outro lugar, Cloud API, aviso "Confira a conexão" e limite de sessões com os textos, selos e botões que `src/views/whatsapp.ts` usa hoje (NPS-04, AC 7)
Proof: run web | ✔ NPS-04 AC7:

**C44** - IF o worker não responde THEN o Next SHALL mostrar “Não foi possível consultar o WhatsApp. Tente de novo em instantes.” como aviso de erro no mesmo cartão (NPS-04, AC 8)
Proof: run web | ✔ NPS-04 AC8:

**C45** - WHILE a conexão está em andamento o Next SHALL atualizar o estado a cada 2 segundos sem recarregar a página (NPS-04, AC 9)
Proof: run web | ✔ NPS-04 AC9:

**C46** - WHEN a loja usa "Desconectar" THEN o Next SHALL desconectar só depois da confirmação “Desconectar o WhatsApp? Novos contatos deixam de chegar.” (NPS-04, AC 10)
Proof: run web | ✔ NPS-04 AC10:

**C47** - WHILE um pedido de conectar ou desconectar está em andamento o Next SHALL manter o botão desabilitado (NPS-04, AC 11)
Proof: run web | ✔ NPS-04 AC11:

**C48** - WHEN a loja abre "Alterar origem" de um contato "Anúncio" sem clique rastreado THEN o Next SHALL mostrar "Anúncio" selecionado e não escolhível (NPS-05, AC 1)
Proof: run web | ✔ NPS-05 AC1:

**C49** - WHEN a loja escolhe "Site" nessa janela THEN o Next SHALL gravar a origem "Site" e mostrar “Origem atualizada.” (NPS-05, AC 2)
Proof: run web | ✔ NPS-05 AC2:

**C50** - WHEN a loja toca em “N novos contatos” THEN o Next SHALL mostrar a página 1 com os filtros atuais, incluindo os contatos novos, atualizar o endereço e tirar o aviso, sem recarregar a página (NPS-05, AC 3)
Proof: run web | ✔ NPS-05 AC3:

**C51** - IF a leitura pedida pelo aviso falha THEN o Next SHALL manter a lista e o aviso como estão (NPS-05, AC 4)
Proof: run web | ✔ NPS-05 AC4:

**C52** - IF a loja confirma "Vendeu" de um contato já vendido THEN o sistema SHALL manter só a venda gravada e recusar com “Esse contato já foi marcado como vendido.” (NPS-05, AC 5)
Proof: run unit | ✔ NPS-05 AC5:

**C53** - WHEN essa recusa chega THEN o Next SHALL fechar a janela de venda, mostrar a mensagem no aviso da tela sem "Desfazer" e reler a lista e Marcados (NPS-05, AC 6)
Proof: run web | ✔ NPS-05 AC6:

**C54** - IF `/painel/resultados`, `/painel/funil` ou `/painel/whatsapp` é pedido sem sessão válida de loja THEN o Next SHALL redirecionar como já faz em `/painel` (login, admin ou senha) sem enviar dados da loja (NPS-06, AC 1)
Proof: run web | ✔ NPS-06 AC1:

**C55** - IF um pedido a `/painel/api/` chega sem sessão válida de loja THEN o Next SHALL responder 401 em JSON com `Cache-Control: no-store` (NPS-06, AC 2)
Proof: run web | ✔ NPS-06 AC2:

**C56** - IF um pedido de gravação chega com `Origin` de outro host, sem `Origin` ou sem corpo JSON THEN o Next SHALL recusá-lo com 403 sem chamar nenhum serviço (NPS-06, AC 3)
Proof: run web | ✔ NPS-06 AC3:

**C57** - The Next SHALL identificar a loja somente pela sessão (NPS-06, AC 4)
Proof: run web | ✔ NPS-06 AC4:

**C58** - The Next SHALL servir as três telas com a CSP atual, nonce novo por resposta, sem `unsafe-inline` nem `unsafe-eval`, e o navegador SHALL registrar zero violações (NPS-06, AC 5)
Proof: run web | ✔ NPS-06 AC5:

**C59** - The Next SHALL mostrar nas três telas o menu, o contador e os alertas de Contatos, com o item da tela atual marcado (NPS-06, AC 6)
Proof: run web | ✔ NPS-06 AC6:

**C60** - WHEN o Caddy recebe `/painel/resultados` ou `/painel/funil` THEN o Caddy SHALL encaminhar ao Next, e `/painel/sem-resposta` SHALL continuar no Fastify (NPS-06, AC 7)
Proof: run web | ✔ NPS-06 AC7:

**C61** - WHEN a troca de uma tela é feita THEN o Fastify SHALL responder 404 às rotas antigas dela, páginas e ações, incluindo `/painel/whatsapp/estado`, `conectar` e `desconectar` (NPS-06, AC 8)
Proof: run web | ✔ NPS-06 AC8:

**C62** - The sistema SHALL manter a suíte, o `typecheck` e o `build` sem falha (NPS-06, AC 9)
Proof: `npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web`

**C63** - IF o worker cai com a tela de WhatsApp aberta THEN o Next SHALL mostrar o aviso de consulta indisponível na próxima leitura (Edge case 1)
Proof: run web | ✔ NPS EDGE1:

**C64** - IF a sessão expira com o Funil aberto THEN o Next SHALL mandar para `/login` na próxima ação (Edge case 2)
Proof: run web | ✔ NPS EDGE2:

---

## Handoff

**Settled mid-build:** none
**Dispatched:** lote 1 (T1-T9) enviado em 2026-12-02; lote 1 returned; lote 2 (T10-T15) enviado sobre d92d918; lote 2 returned; lote 3 (T16-T19) enviado sobre 8fb2ae4; lote 3 returned; Verifier e telas (rodada 1) enviados sobre 12a5cca; ambos returned
**Walked:** 2026-12-02, build de produção do Next atrás do proxy de teste com o Fastify (`npm run web:build && npx tsx /tmp/claude-1000/-home-milton-projetos-tracker/88889925-15cf-4113-befe-59a2cecff169/scratchpad/walk.mts`: sobe banco temporário, login `loja` / `loja-pass-123` e tira as 12 imagens a 1280×800 e 390×844, página inteira)
- Resultados (login, menu Resultados, loja Baileys com análise "Só horários" e 34 contatos): 30 dias trocou sem recarregar; sem rede, 90 dias manteve 30 dias sem mensagem e, com a rede de volta, mostrou 90 dias sozinho
- Período lembrado (menu Contatos e volta): reabriu `atalho=30`; depois de "Ver", reabriu as mesmas datas
- Funil (menu Funil; vazio = antes de criar etapas): criar, renomear, subir e excluir sem recarregar, com a confirmação; a segunda aba desatualizada excluiu outra etapa e releu a lista
- WhatsApp (menu WhatsApp; desconectado de início, QR após "Conectar WhatsApp", conectado após o socket falso abrir): confirmação ao desconectar, sem recarregar
- Contatos: "Site" gravado num contato "Anúncio"; "N novos contatos" atualizou sem recarregar; segunda venda em outra aba recusada com o aviso e só R$ 150,00 gravado
- Acesso: sem sessão as três telas dão 303 para `/login`; o Fastify responde 404 às três

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5
```
