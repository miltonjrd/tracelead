# Painel de contatos no Next.js Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/next-panel-contacts/design.md`
**Status**: Approved
**Approved**: 2026-12-01 - user: "depois que terminar, pode executar as tasks, em subagents. Não pergunte nada, pois vou estar fora do PC. Só execute e deixe na spec suas assumptions"
**Build**: `npm run typecheck; npm run build; npm run web:build`
**Run unit**: `npx tsx --test --test-reporter=spec test/*.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-reporter=spec test/web/*.test.ts`

Os testes do navegador pedem `npx playwright install chromium` uma vez. Os testes de imagem e Compose pedem Docker. Cada teste leva no nome o id do critério (`NPC-02 AC11:`), que é a linha que a prova lê.

---

## Test Coverage Matrix

> Gerada a partir do código e da spec; confirmar antes de executar. Diretrizes encontradas: README (`npm test`); sem `AGENTS.md` nem `CONTRIBUTING.md`, aplicado o padrão forte. Os testes existentes ficam em `test/*.test.ts` (serviços e Fastify, banco em memória) e `test/web/*.test.ts` (Next em build de produção, com Playwright).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Serviços e rotas do Fastify (`src/`) | integration | Todos os ramos; 1:1 com os critérios; cada caso de borda | `test/*.test.ts` | `npm test` |
| Rotas JSON e proxy do Next (`web/app/painel/api`, `web/proxy.ts`) | e2e | Cada rota: caminho feliz, borda e erro | `test/web/*.test.ts` | Run web |
| Componentes do Next (`web/app/painel/*.tsx`) | e2e | Cada critério de tela, no navegador, contra o build de produção | `test/web/*.test.ts` | Run web |
| Núcleo dos alertas no navegador (`web/lib/alerts/alerts.ts`) | integration | Os casos do `public/alerts.js` original, com navegador falso | `test/*.test.ts` | `npm test` |
| Compose e Caddy de produção | e2e | Cada rota e o recriar do Next, em `compose.test.ts` (Docker) | `test/web/compose.test.ts` | Run web |
| Imagens e README | none | Provas por comando em `## Checks` | - | Build |

## Gate Check Commands

> Gerada do código; confirmar antes de executar.

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas em `src/` e no núcleo dos alertas | `npm test` |
| Full | Tarefas em `web/` e no Caddy do teste | `npm test` e `npm run test:web` |
| Build | Fim de fase e tarefas de imagem, Compose e README | `npm run typecheck && npm run build && npm run web:build && npm test` |

---

## Execution Plan

Fases em ordem; dentro de cada uma, as tarefas rodam em sequência.

### Phase 1: Serviços e Fastify

```
T1 → T2 → T3 → T4 → T5 → T6
```

### Phase 2: Base do Next

```
T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13
```

### Phase 3: Rotas JSON

```
T13 → T14 → T15 → T16
```

### Phase 4: Tela de contatos

```
T16 → T17 → T18 → T19 → T20 → T21 → T22 → T23 → T24 → T25
```

### Phase 5: Alertas

```
T25 → T26 → T27 → T28
```

### Phase 6: Troca da rota

```
T28 → T29 → T30 → T31
```

### Phase 7: Pronto para publicar

```
T31 → T32 → T33 → T34 → T35 → T36 → T37 → T38
```

---

## Task Breakdown

### T1: Impedir a venda dupla em `markSold`

**What**: Impedir a venda dupla em `markSold`
**Where**: `src/services/panel.ts`
**Depends on**: None
**Reuses**: `markSold`, `keepMark`
**Requirement**: NPC-02

**Done when**:

- [x] Dentro da transação, contato já `vendeu` não recebe outra venda e a função devolve sem erro
- [x] A transação das gravações do painel abre como `IMMEDIATE`
- [x] Teste com 100 chamadas simultâneas ao mesmo contato termina com uma venda
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `fix(panel): never record a second sale for a sold contact`

---

### T2: Contar contatos novos com o filtro da lista

**What**: Contar contatos novos com o filtro da lista
**Where**: `src/services/panel.ts`
**Depends on**: T1
**Reuses**: o `where` de `listPanel`
**Requirement**: NPC-04

**Done when**:

- [x] `openFilter(client, query, now)` extraído de `listPanel`, sem mudar o resultado da lista
- [x] `countNewContacts(db, client, query, since, now)` conta contatos em aberto que casam com os filtros e têm `firstMessageAt > since`
- [x] Testes: filtro de busca, origem, etapa e período; marcado e de outra loja não contam
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(panel): count new contacts with the list filters`

---

### T3: Montar os dados da lista que a loja lê

**What**: Montar os dados da lista que a loja lê
**Where**: `src/services/panelView.ts`
**Depends on**: T2
**Reuses**: `when`, `expiry`, `dayTotal`, `periodLabel` e `listHref` de `src/views/panel.ts`, `ORIGEM_LABEL`
**Requirement**: NPC-01

**Done when**:

- [x] `toPanelDto(data, client, now)` devolve linhas, marcados, totais, paginação e rótulos como a tela de hoje (“Hoje, às 22:02 · última: hoje, às 22:07”, “Sai da lista em 3 dias”, “Vendeu R$ 150,00”, “Total do dia · 1 venda”)
- [x] `periodShortcuts(today)` devolve Hoje, Ontem, 7 dias e 30 dias com De e até
- [x] `src/views/panel.ts` passa a importar os rótulos daqui, sem mudar o HTML do Fastify
- [x] Testes: cada rótulo, fuso da loja, lista vazia e “nunca recebeu contato”
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(panel): build the contact list data in a service`

---

### T4: Textos das ações do painel num serviço

**What**: Textos das ações do painel num serviço
**Where**: `src/services/panelView.ts`
**Depends on**: T3
**Reuses**: os textos de `src/routes/panel.ts`
**Requirement**: NPC-02

**Done when**:

- [x] `actionMessage(acao, resultado)` devolve “Venda de R$ 150,00 registrada.”, “Contato marcado como não comprou.”, “Contato voltou para "Contatos".” e “Origem atualizada.”
- [x] `src/routes/panel.ts` passa a usá-la, sem mudar as respostas
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `refactor(panel): share the action messages`

---

### T5: Leads em dados no feed de alertas

**What**: Leads em dados no feed de alertas
**Where**: `src/views/alerts.ts`
**Depends on**: T4
**Reuses**: `alertFeed`, `who`, `formatSpan`
**Requirement**: NPC-06

**Done when**:

- [x] `alertFeed` ganha `leads` com `contactId`, `quem`, `espera` e `ate`, mantendo `blockHtml`, `items`, `count`, `connected` e `summaryTitle`
- [x] Testes existentes de `alertFeed` seguem verdes e um novo confere os campos novos
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(alerts): add the leads as data to the feed`

---

### T6: Resposta JSON ao dispensar um lead

**What**: Resposta JSON ao dispensar um lead
**Where**: `src/routes/panel.ts`
**Depends on**: T5
**Reuses**: `dismissWait`, `alertFeed`
**Requirement**: NPC-06

**Done when**:

- [x] `POST /painel/sem-resposta/:id/dispensar` com `Accept: application/json` devolve o feed em JSON
- [x] Sem esse cabeçalho a resposta é a de hoje (HTML para HTMX, redirecionamento sem HTMX)
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(alerts): answer the dismissal in JSON`

---

### T7: Proxy do harness com as regras do Caddy

**What**: Proxy do harness com as regras do Caddy
**Where**: `test/web/harness.ts`
**Depends on**: T6
**Reuses**: `startNext`, `seed`
**Requirement**: NPC-07

**Done when**:

- [x] `startProxy` reencaminha `/painel`, `/painel/api/`, `/painel/whatsapp` e `/_next/` ao Next e o resto ao Fastify, com a regra que diferencia maiúsculas e minúsculas
- [x] Os testes do spike seguem verdes
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `test(web): add a proxy that mirrors the Caddy routes`

---

### T8: URL com hash do estilo do Fastify

**What**: URL com hash do estilo do Fastify
**Where**: `web/lib/assets.ts`
**Depends on**: T7
**Reuses**: `assetUrl` de `src/routes/static.ts`
**Requirement**: NPC-07

**Done when**:

- [x] `cssUrl()` devolve `/static/app.css?v=<hash>` com o mesmo hash que o Fastify usa, sem importar o `htmx.org`
- [x] Teste compara com `assetUrl("app.css")`
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(web): link the shared stylesheet by its hash`

---

### T9: Porta de entrada comum das rotas JSON

**What**: Porta de entrada comum das rotas JSON
**Where**: `web/lib/api.ts`
**Depends on**: T8
**Reuses**: `resolveSession`, `storeRedirect`, `config()`
**Requirement**: NPC-07

**Done when**:

- [x] `storeFromRequest` devolve a loja da sessão ou uma resposta 401 em JSON
- [x] `guardWrite` devolve 403 sem `Origin`, com `Origin` de outro host (conferido contra `x-forwarded-host` ou `host`) ou sem corpo `application/json`
- [x] `json()` põe `Cache-Control: no-store`
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(web): add the shared entry for the json routes`

---

### T10: Proxy responde 401 JSON na API sem sessão

**What**: Proxy responde 401 JSON na API sem sessão
**Where**: `web/proxy.ts`
**Depends on**: T9
**Reuses**: `storeRedirect`
**Requirement**: NPC-07

**Done when**:

- [x] `/painel/api/` sem sessão válida responde 401 em JSON, sem redirecionar
- [x] `/painel` e demais caminhos seguem como no spike
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): answer 401 to api calls without a session`

---

### T11: Codificar e ler o cookie de filtros

**What**: Codificar e ler o cookie de filtros
**Where**: `web/lib/filters.ts`
**Depends on**: T10
**Reuses**: `parsePanelQuery`
**Requirement**: NPC-03

**Done when**:

- [x] `encodeFilters` guarda `q`, `origem`, `etapa`, `de`, `ate` e `por`, nunca a página; o nome do cookie leva o id da loja
- [x] `decodeFilters` ignora só o valor inválido e mantém o resto
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(web): encode the list filters for the cookie`

---

### T12: Proxy abre `/painel` com os filtros lembrados

**What**: Proxy abre `/painel` com os filtros lembrados
**Where**: `web/proxy.ts`
**Depends on**: T11
**Reuses**: `decodeFilters`
**Requirement**: NPC-03

**Done when**:

- [x] `GET /painel` sem nenhum parâmetro e com cookie não vazio responde 307 para `/painel?<filtros>`
- [x] Com qualquer parâmetro, inclusive vazio, não redireciona
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): reopen the list with the remembered filters`

---

### T13: Menu, rodapé e estilo das telas do Next

**What**: Menu, rodapé e estilo das telas do Next
**Where**: `web/app/painel/layout.tsx`
**Depends on**: T12
**Reuses**: `panelNav`, `page()` de `src/views/layout.ts`, `requireStore`
**Requirement**: NPC-05

**Done when**:

- [x] Menu com Contatos, Resultados, Funil e WhatsApp, o item atual marcado, contador de leads sem resposta só para loja com alerta, “Trocar senha” e “Sair”
- [x] Carrega o estilo por `cssUrl()` e nenhum estilo em linha
- [x] `/painel/whatsapp` passa a usar o layout
- [x] Teste compara itens, ordem e endereços com `panelNav` do Fastify
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the panel shell with the menu`

---

### T14: Rota de leitura da lista

**What**: Rota de leitura da lista
**Where**: `web/app/painel/api/contatos/route.ts`
**Depends on**: T13
**Reuses**: `listPanel`, `toPanelDto`, `storeFromRequest`
**Requirement**: NPC-01

**Done when**:

- [x] `GET /painel/api/contatos` devolve `PanelDto` para os filtros pedidos, da loja da sessão, ignorando qualquer id de loja enviado
- [x] Valores inválidos seguem a regra de `parsePanelQuery`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the contact list api`

---

### T15: Rota de contagem de contatos novos

**What**: Rota de contagem de contatos novos
**Where**: `web/app/painel/api/contatos/novos/route.ts`
**Depends on**: T14
**Reuses**: `countNewContacts`
**Requirement**: NPC-04

**Done when**:

- [x] `GET /painel/api/contatos/novos` devolve só `{ novos }`, sem nome nem telefone
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the new contacts count api`

---

### T16: Rota das ações sobre um contato

**What**: Rota das ações sobre um contato
**Where**: `web/app/painel/api/contatos/[id]/[acao]/route.ts`
**Depends on**: T15
**Reuses**: `markSold`, `markNotBought`, `reopen`, `setContactStage`, `setOrigem`, `actionMessage`, `guardWrite`
**Requirement**: NPC-02

**Done when**:

- [x] `POST` de `venda`, `nao-comprou`, `reabrir`, `etapa` e `origem` grava pelos serviços e devolve `{ mensagem, desfazer }`
- [x] `PanelError` vira 422 `{ erro }`; contato de outra loja é recusado; `Origin` inválido leva 403
- [x] Falha inesperada vai ao log só com loja e contato
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the contact action api`

---

### T17: Linhas de contato e de marcados

**What**: Linhas de contato e de marcados
**Where**: `web/app/painel/rows.tsx`
**Depends on**: T16
**Reuses**: `contactCard`, `ledgerRow`
**Requirement**: NPC-01

**Done when**:

- [x] `ContactRow` e `LedgerRow` com as classes e a estrutura de `src/views/panel.ts`, sem `style`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): render the contact and ledger rows`

---

### T18: Barra de busca e filtros

**What**: Barra de busca e filtros
**Where**: `web/app/painel/filter-bar.tsx`
**Depends on**: T17
**Reuses**: o formulário de `panelPage`, `periodShortcuts`
**Requirement**: NPC-01

**Done when**:

- [x] Busca, origem, etapa, De e até e os atalhos de período; o formulário envia todos os campos, vazios incluídos; “Limpar” aparece só com filtro
- [x] Funciona sem JavaScript (formulário GET)
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): render the search and filter bar`

---

### T19: Paginação

**What**: Paginação
**Where**: `web/app/painel/pager.tsx`
**Depends on**: T18
**Reuses**: `pagination`, `PAGER_ICONS`
**Requirement**: NPC-01

**Done when**:

- [x] Primeira, anterior, próxima e última página e “Por página”, com os filtros mantidos nos endereços
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): render the pager`

---

### T20: Página de contatos com a primeira leitura no HTML

**What**: Página de contatos com a primeira leitura no HTML
**Where**: `web/app/painel/page.tsx`
**Depends on**: T19
**Reuses**: `requireStore`, `askWorker`, `screenModel`, `connectionHealth`, `listPanel`, `toPanelDto`
**Requirement**: NPC-01

**Done when**:

- [x] Mostra cabeçalho, chip de WhatsApp, avisos, filtros, lista, paginação e Marcados com os textos das capturas
- [x] Estados vazios: tudo marcado, WhatsApp desconectado, nunca recebeu contato e filtro sem resultado
- [x] Worker sem resposta em 3 s mostra a lista e o aviso no lugar do chip
- [x] Imagens `contatos-desktop.running.png` e `contatos-mobile.running.png` salvas em `.specs/features/next-panel-contacts/captures/`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): serve the contact list page`

---

### T21: Estado da lista, ações, aviso e erro por contato

**What**: Estado da lista, ações, aviso e erro por contato
**Where**: `web/app/painel/contacts-view.tsx`
**Depends on**: T20
**Reuses**: as rotas de `T14` e `T16`
**Requirement**: NPC-02

**Done when**:

- [x] Vendeu, Não comprou e Desfazer movem o contato entre as listas sem recarregar, só depois do servidor confirmar, relendo a lista e Marcados
- [x] Aviso com “Desfazer”, controles do contato desabilitados durante a ação e erro junto do contato
- [x] Etapa gravada sem recarregar
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): mark contacts without reloading`

---

### T22: Janela "Registrar venda"

**What**: Janela "Registrar venda"
**Where**: `web/app/painel/sale-dialog.tsx`
**Depends on**: T21
**Reuses**: o diálogo de `contactCard`
**Requirement**: NPC-02

**Done when**:

- [x] `<dialog>` com “Registrar venda”, “Valor da venda para …”, “R$”, Cancelar e Confirmar, como em `captures/venda-mobile.png`
- [x] Valor inválido mantém a janela aberta com a mensagem do serviço
- [x] Imagem `venda-mobile.running.png` salva em `.specs/features/next-panel-contacts/captures/`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the sale dialog`

---

### T23: Janela "Alterar origem"

**What**: Janela "Alterar origem"
**Where**: `web/app/painel/origin-dialog.tsx`
**Depends on**: T22
**Reuses**: o diálogo de origem de `contactCard`, `ORIGENS_MANUAIS`
**Requirement**: NPC-02

**Done when**:

- [x] Contato sem clique rastreado abre a janela, escolhe a origem e a grava sem recarregar
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): add the origin dialog`

---

### T24: Gravar o cookie de filtros a cada mudança

**What**: Gravar o cookie de filtros a cada mudança
**Where**: `web/app/painel/filter-memory.tsx`
**Depends on**: T23
**Reuses**: `encodeFilters`
**Requirement**: NPC-03

**Done when**:

- [x] Cada mudança de filtro grava o cookie da loja, inclusive vazio; “Limpar” o apaga
- [x] Sem cookies a lista funciona do mesmo jeito
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): remember the list filters in a cookie`

---

### T25: Aviso de contatos novos

**What**: Aviso de contatos novos
**Where**: `web/app/painel/new-contacts-notice.tsx`
**Depends on**: T24
**Reuses**: `/painel/api/contatos/novos`
**Requirement**: NPC-04

**Done when**:

- [x] Consulta a cada 15 s com a aba visível, de imediato ao voltar, e em silêncio quando falha
- [x] Mostra “1 novo contato” ou “N novos contatos” sem mexer nas linhas; tocar mostra a página 1 com os filtros atuais
- [x] Não troca a lista com janela aberta
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): announce new contacts without moving the list`

---

### T26: Núcleo dos alertas no navegador

**What**: Núcleo dos alertas no navegador
**Where**: `web/lib/alerts/alerts.ts`
**Depends on**: T25
**Reuses**: `public/alerts.js`, `test/alertBrowser.ts`
**Requirement**: NPC-06

**Done when**:

- [x] `createAlerts(env)` consulta `/painel/sem-resposta` a cada 30 s, avisa uma vez por espera, com som e notificação, e usa as chaves `tl-alertas` e `tl-avisadas`
- [x] Teste com navegador falso cobre os casos do original
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Status**: Done
**Commit**: `feat(web): port the lead alerts to typescript`

---

### T27: Contador do menu e aviso de som bloqueado

**What**: Contador do menu e aviso de som bloqueado
**Where**: `web/lib/alerts/alerts-provider.tsx`
**Depends on**: T26
**Reuses**: `alertBadge`, `soundBlockedNote`
**Requirement**: NPC-06

**Done when**:

- [x] O contador do menu e o aviso “Toque na tela para liberar o som dos alertas.” seguem o feed
- [x] Loja sem alerta não consulta o feed
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): keep the menu counter current`

---

### T28: Bloco "Sem resposta" e controles

**What**: Bloco "Sem resposta" e controles
**Where**: `web/lib/alerts/alerts-block.tsx`
**Depends on**: T27
**Reuses**: `alertBlock`, `alertControls`
**Requirement**: NPC-06

**Done when**:

- [x] Bloco com os leads em dados, aviso de lista desatualizada, “Não precisa responder” e os controles “Ativar alertas”, “Som” e “Notificação no Windows”
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(web): render the unanswered leads block`

---

### T29: Caddy do teste passa `/painel` e a API ao Next

**What**: Caddy do teste passa `/painel` e a API ao Next
**Where**: `Caddyfile.spike`
**Depends on**: T28
**Reuses**: a regra de `/painel/whatsapp`
**Requirement**: NPC-07

**Done when**:

- [x] `/painel`, `/painel/api/` e `/painel/whatsapp` vão ao Next; o resto, ao Fastify, com a regra que diferencia maiúsculas e minúsculas
- [x] `test/web/compose.test.ts` cobre as rotas novas
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `feat(caddy): route the panel and its api to next`

---

### T30: Tirar do Fastify a lista e as ações de contato

**What**: Tirar do Fastify a lista e as ações de contato
**Where**: `src/routes/panel.ts`
**Depends on**: T29
**Reuses**: —
**Requirement**: NPC-07

**Done when**:

- [x] `GET /painel` e `POST /painel/contatos/:id/{venda,nao-comprou,reabrir,etapa,origem}` respondem 404
- [x] Testes de `flow`, `funnel`, `adminCreateClient`, `alertRefresh` e `alertNotify` que dependiam dessa tela passam a usar a API do Next ou os serviços, sem perder cobertura
- [x] Gate `full` passa

**Tests**: integration
**Gate**: full
**Status**: Done
**Commit**: `refactor(panel): drop the contact list from fastify`

---

### T31: Tirar as views mortas da lista

**What**: Tirar as views mortas da lista
**Where**: `src/views/panel.ts`
**Depends on**: T30
**Reuses**: —
**Requirement**: NPC-07

**Done when**:

- [x] Saem `panelPage`, `contactLists`, `contactCard`, `ledgerRow` e `avisoRegion` e o que só eles usavam; `panelNav` fica
- [x] Gate `build` passa

**Tests**: integration
**Gate**: build
**Status**: Done
**Commit**: `refactor(panel): remove the dead list views`

---

### T32: Dependências do Next num pacote próprio

**What**: Dependências do Next num pacote próprio
**Where**: `web/package.json`
**Depends on**: T31
**Reuses**: `package.json`, `package-lock.json`
**Requirement**: NPC-08

**Done when**:

- [x] `next`, `react`, `react-dom` e `qrcode` (usado só pela tela de WhatsApp do Next e pela do Fastify, que o mantém) conforme a decisão registrada no commit; `playwright` só em desenvolvimento
- [x] `npm ci --omit=dev` na raiz não instala `next`, `react` nem `playwright`
- [x] Gate `build` passa

**Tests**: integration
**Gate**: build
**Status**: Done
**Commit**: `build: give the next app its own dependencies`

---

### T33: Imagem do worker sem o Next

**What**: Imagem do worker sem o Next
**Where**: `Dockerfile`
**Depends on**: T32
**Reuses**: `Dockerfile` atual
**Requirement**: NPC-08

**Done when**:

- [x] A imagem não tem `node_modules/next`, `node_modules/react` nem `node_modules/playwright`
- [x] Tamanho próximo de 574 MB
- [x] Gate `build` passa

**Tests**: none
**Gate**: build
**Status**: Done
**Commit**: `build(docker): keep next out of the worker image`

---

### T34: Saída `standalone` do Next

**What**: Saída `standalone` do Next
**Where**: `web/next.config.ts`
**Depends on**: T33
**Reuses**: —
**Requirement**: NPC-08

**Done when**:

- [x] `output: "standalone"` com `outputFileTracingRoot` na raiz do repositório; o build gera o servidor com os arquivos de `src/` que importa
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `build(web): emit a standalone server`

---

### T35: Imagem de produção do Next

**What**: Imagem de produção do Next
**Where**: `Dockerfile.web`
**Depends on**: T34
**Reuses**: `Dockerfile.spike`
**Requirement**: NPC-08

**Done when**:

- [x] Sem dependências de desenvolvimento, `playwright` nem `typescript`, rodando como usuário não root
- [x] Gate `build` passa

**Tests**: none
**Gate**: build
**Status**: Done
**Commit**: `build(docker): add the web image`

---

### T36: Compose de produção com o Next

**What**: Compose de produção com o Next
**Where**: `docker-compose.yml`
**Depends on**: T35
**Reuses**: `docker-compose.spike.yml`
**Requirement**: NPC-08

**Done when**:

- [x] Serviço `web` ao lado do `app`, API interna sem porta publicada, `INTERNAL_API_TOKEN` obrigatório para o `web` e `.env.example` atualizado
- [x] Recriar o `web` não reinicia o `app`
- [x] `test/web/compose.test.ts` cobre os critérios NPC-08 AC3 com o Compose de produção
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `build(compose): run the web service in production`

---

### T37: Caddy de produção com as rotas do Next

**What**: Caddy de produção com as rotas do Next
**Where**: `Caddyfile`
**Depends on**: T36
**Reuses**: `Caddyfile.spike`
**Requirement**: NPC-08

**Done when**:

- [x] `/painel`, `/painel/api/`, `/painel/whatsapp` e `/_next/` ao `web`; o resto ao `app`
- [x] `test/web/compose.test.ts` cobre NPC-08 AC4
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Status**: Done
**Commit**: `build(caddy): route the panel to the web service`

---

### T38: Ordem de publicação no README

**What**: Ordem de publicação no README
**Where**: `README.md`
**Depends on**: T37
**Reuses**: a seção de deploy do README
**Requirement**: NPC-08

**Done when**:

- [x] Descreve a ordem: o worker, com a migração do banco, antes do Next, e como recriar só o Next
- [x] Gate `build` passa

**Tests**: none
**Gate**: build
**Status**: Done
**Commit**: `docs(readme): describe the release order`

---

## Checks

**C1** - A lista numa janela de 1280 px é a de `captures/contatos-desktop.png` (NPC-01, AC 1)
Proof: browser captures/contatos-desktop.running.png

**C2** - A lista numa janela de 390 px é a de `captures/contatos-mobile.png` (NPC-01, AC 2)
Proof: browser captures/contatos-mobile.running.png

**C3** - Para a mesma consulta, a tela lista os contatos que `listPanel` devolve, e `web/` não repete a regra de filtro (NPC-01, AC 3)
Proof: run web | ✔ NPC-01 AC3:

**C4** - Busca, origem, etapa, atalho de período e De/até listam só os que casam e põem os filtros no endereço (NPC-01, AC 4)
Proof: run web | ✔ NPC-01 AC4:

**C5** - Origem desconhecida, data inválida e página fora do intervalo seguem a regra de `parsePanelQuery`, sem erro (NPC-01, AC 5)
Proof: run web | ✔ NPC-01 AC5:

**C6** - Os botões de página e "Por página" mostram a página pedida com os filtros mantidos (NPC-01, AC 6)
Proof: run web | ✔ NPC-01 AC6:

**C7** - Sem contato em aberto, sem filtro e com WhatsApp conectado, aparece “Tudo marcado. Novos contatos do WhatsApp aparecem aqui.” (NPC-01, AC 7)
Proof: run web | ✔ NPC-01 AC7:

**C8** - Com WhatsApp Baileys desconectado e sem contato em aberto, aparece “Conecte o WhatsApp para começar. Os contatos só chegam depois da conexão.” (NPC-01, AC 8)
Proof: run web | ✔ NPC-01 AC8:

**C9** - Loja sem nenhum contato vê o texto “Nenhum contato ainda. Quando alguém clicar no anúncio…” (NPC-01, AC 9)
Proof: run web | ✔ NPC-01 AC9:

**C10** - Filtro sem resultado mostra “Nenhum contato encontrado” com os critérios, e aponta “Marcados” quando o contato está lá (NPC-01, AC 10)
Proof: run web | ✔ NPC-01 AC10:

**C11** - Com o WhatsApp desconectado e sem estar conectando, aparece “WhatsApp desconectado. Conecte para receber novos contatos” (NPC-01, AC 11)
Proof: run web | ✔ NPC-01 AC11:

**C12** - Worker sem resposta em 3 s: lista normal e “Não foi possível consultar o WhatsApp. Tente de novo em instantes.” no lugar do chip (NPC-01, AC 12)
Proof: run web | ✔ NPC-01 AC12:

**C13** - "Vendeu" abre a janela de `captures/venda-mobile.png` (NPC-02, AC 1)
Proof: browser captures/venda-mobile.running.png

**C14** - Valor válido registra a venda, move o contato para Marcados com o valor, atualiza total e contagens e mostra “Venda de R$ 150,00 registrada.” com "Desfazer", sem recarregar (NPC-02, AC 2)
Proof: run web | ✔ NPC-02 AC2:

**C15** - Valor vazio ou inválido mantém a janela aberta com “Digite o valor da venda, por exemplo 150 ou 1.250,90.” e não grava venda (NPC-02, AC 3)
Proof: run web | ✔ NPC-02 AC3:

**C16** - "Não comprou" move o contato para Marcados e mostra “Contato marcado como não comprou.” com "Desfazer", sem recarregar (NPC-02, AC 4)
Proof: run web | ✔ NPC-02 AC4:

**C17** - "Desfazer", no aviso e na linha de Marcados, devolve o contato à lista com “Contato voltou para "Contatos".” (NPC-02, AC 5)
Proof: run web | ✔ NPC-02 AC5:

**C18** - Venda já exportada ao Google Ads mantém o contato marcado e mostra “Essa venda já foi enviada ao Google Ads. Peça a correção ao gestor.” (NPC-02, AC 6)
Proof: run web | ✔ NPC-02 AC6:

**C19** - Escolher etapa ou "Sem etapa" grava sem recarregar (NPC-02, AC 7)
Proof: run web | ✔ NPC-02 AC7:

**C20** - "Alterar origem" grava a origem e mostra “Origem atualizada.” sem recarregar (NPC-02, AC 8)
Proof: run web | ✔ NPC-02 AC8:

**C21** - Durante a ação, os controles do contato ficam desabilitados (NPC-02, AC 9)
Proof: run web | ✔ NPC-02 AC9:

**C22** - Falha da ação mantém o contato onde está, com a mensagem de erro junto dele, sem mostrá-lo como marcado (NPC-02, AC 10)
Proof: run web | ✔ NPC-02 AC10:

**C23** - Duas marcações de venda do mesmo contato deixam uma única venda, e 100 pedidos repetidos também (NPC-02, AC 11)
Proof: run unit | ✔ NPC-02 AC11:

**C24** - Ação com o id de um contato de outra loja é recusada sem alterar dados (NPC-02, AC 12)
Proof: run web | ✔ NPC-02 AC12:

**C25** - Pedido de gravação sem `Origin`, com `Origin` de outro host ou sem corpo JSON leva 403 e nenhum serviço é chamado (NPC-02, AC 13)
Proof: run web | ✔ NPC-02 AC13:

**C26** - Ao fim de cada ação a lista e Marcados são relidos do servidor (NPC-02, AC 14)
Proof: run web | ✔ NPC-02 AC14:

**C27** - Falha de ação vai ao log só com loja e contato, sem nome, telefone ou valor (NPC-02, AC 15)
Proof: run web | ✔ NPC-02 AC15:

**C28** - Mudar qualquer filtro grava um cookie, um por loja (NPC-03, AC 1)
Proof: run web | ✔ NPC-03 AC1:

**C29** - Recarregar com filtros no endereço mostra os mesmos filtros e resultado (NPC-03, AC 2)
Proof: run web | ✔ NPC-03 AC2:

**C30** - Abrir Contatos pelo menu, sem filtros no endereço, aplica os filtros guardados e os põe no endereço (NPC-03, AC 3)
Proof: run web | ✔ NPC-03 AC3:

**C31** - "Limpar" mostra a lista sem filtros e esquece os guardados (NPC-03, AC 4)
Proof: run web | ✔ NPC-03 AC4:

**C32** - Outra loja no mesmo navegador não recebe os filtros da primeira (NPC-03, AC 5)
Proof: run web | ✔ NPC-03 AC5:

**C33** - Filtro guardado que não vale mais é ignorado e os outros valem (NPC-03, AC 6)
Proof: run unit | ✔ NPC-03 AC6:

**C34** - Abrir Contatos pelo menu mostra a página 1 (NPC-03, AC 7)
Proof: run web | ✔ NPC-03 AC7:

**C35** - Com a lista aberta e a aba visível, a consulta de contatos novos roda a cada 15 s (NPC-04, AC 1)
Proof: run web | ✔ NPC-04 AC1:

**C36** - Contato novo mostra “1 novo contato” ou “N novos contatos” sem mudar as linhas na tela (NPC-04, AC 2)
Proof: run web | ✔ NPC-04 AC2:

**C37** - Tocar no aviso mostra a página 1 com os filtros atuais e os contatos novos, e tira o aviso (NPC-04, AC 3)
Proof: run web | ✔ NPC-04 AC3:

**C38** - Com a janela de venda ou de origem aberta, as linhas da lista não são trocadas (NPC-04, AC 4)
Proof: run web | ✔ NPC-04 AC4:

**C39** - Consulta que falha deixa a tela como está, sem mensagem, e repete em 15 s (NPC-04, AC 5)
Proof: run web | ✔ NPC-04 AC5:

**C40** - Aba oculta não consulta; ao voltar a ficar visível consulta de imediato (NPC-04, AC 6)
Proof: run web | ✔ NPC-04 AC6:

**C41** - A contagem de contatos novos vem de uma função de `src/services` com as regras de filtro de `listPanel` (NPC-04, AC 7)
Proof: run unit | ✔ NPC-04 AC7:

**C42** - A resposta da consulta traz só a contagem (NPC-04, AC 8)
Proof: run web | ✔ NPC-04 AC8:

**C43** - O menu mostra Contatos, Resultados, Funil e WhatsApp, nessa ordem, com o item atual marcado (NPC-05, AC 1)
Proof: run web | ✔ NPC-05 AC1:

**C44** - Loja com alerta vê o número de leads sem resposta em Contatos, escondido quando é zero (NPC-05, AC 2)
Proof: run web | ✔ NPC-05 AC2:

**C45** - O menu tem os mesmos itens, ordem e endereços nas telas do Next e do Fastify, com o item atual marcado (NPC-05, AC 3)
Proof: run web | ✔ NPC-05 AC3:

**C46** - "Trocar senha" abre `/senha` (NPC-05, AC 4)
Proof: run web | ✔ NPC-05 AC4:

**C47** - "Sair" numa tela do Next encerra a sessão e leva a `/login` (NPC-05, AC 5)
Proof: run web | ✔ NPC-05 AC5:

**C48** - Resultados e Funil abrem as telas do Fastify e Contatos volta ao Next (NPC-05, AC 6)
Proof: run web | ✔ NPC-05 AC6:

**C49** - Loja com alerta tem o contador e o bloco atualizados pela consulta de 30 s a `/painel/sem-resposta` (NPC-06, AC 1)
Proof: run web | ✔ NPC-06 AC1:

**C50** - "Não precisa responder" tira o lead do bloco e baixa o contador sem recarregar (NPC-06, AC 2)
Proof: run web | ✔ NPC-06 AC2:

**C51** - Com o som ativado, uma espera que passa do prazo toca o som uma vez (NPC-06, AC 3)
Proof: run unit | ✔ NPC-06 AC3:

**C52** - Com a notificação ativada, uma espera que passa do prazo notifica “Lead sem resposta” uma vez, sem texto de conversa (NPC-06, AC 4)
Proof: run unit | ✔ NPC-06 AC4:

**C53** - "Ativar alertas" mostra "Som" e "Notificação no Windows" e pede a permissão do navegador (NPC-06, AC 5)
Proof: run web | ✔ NPC-06 AC5:

**C54** - As escolhas e esperas já avisadas guardadas no navegador valem no Next, sem reativar (NPC-06, AC 6)
Proof: run unit | ✔ NPC-06 AC6:

**C55** - Com o som bloqueado aparece “Toque na tela para liberar o som dos alertas.” (NPC-06, AC 7)
Proof: run web | ✔ NPC-06 AC7:

**C56** - Com o WhatsApp desconectado o bloco mostra “WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.” (NPC-06, AC 8)
Proof: run web | ✔ NPC-06 AC8:

**C57** - Loja sem alerta não mostra contador, controles nem bloco e não consulta `/painel/sem-resposta` (NPC-06, AC 9)
Proof: run web | ✔ NPC-06 AC9:

**C58** - Consulta de alertas que falha mantém o contador e o bloco como estão (NPC-06, AC 10)
Proof: run web | ✔ NPC-06 AC10:

**C59** - Tocar na notificação traz à frente a janela de `/painel`, ou abre uma (NPC-06, AC 11)
Proof: run unit | ✔ ALRT C30:

**C60** - `GET /painel/sem-resposta`, `POST …/dispensar`, `/sw.js` e `/manifest.webmanifest` mantêm o contrato de hoje e só ganham `leads` e a resposta JSON (NPC-06, AC 12)
Proof: run unit | ✔ NPC-06 AC12:

**C61** - `/painel` sem sessão válida manda para `/login` sem dados da loja (NPC-07, AC 1)
Proof: run web | ✔ NPC-07 AC1:

**C62** - Admin é mandado de `/painel` para `/admin` (NPC-07, AC 2)
Proof: run web | ✔ NPC-07 AC2:

**C63** - Quem precisa trocar a senha é mandado de `/painel` para `/senha` (NPC-07, AC 3)
Proof: run web | ✔ NPC-07 AC3:

**C64** - A loja vem só da sessão; o id de loja enviado pelo navegador é ignorado (NPC-07, AC 4)
Proof: run web | ✔ NPC-07 AC4:

**C65** - `/painel` leva a CSP do Fastify com nonce novo por resposta, sem `unsafe-inline` nem `unsafe-eval`, e zero violação no navegador (NPC-07, AC 5)
Proof: run web | ✔ NPC-07 AC5:

**C66** - O estilo da tela vem só de arquivos do próprio domínio (NPC-07, AC 6)
Proof: run web | ✔ NPC-07 AC6:

**C67** - O Caddy leva `/painel`, `/painel/api/` e `/painel/whatsapp` ao Next e os demais caminhos de `/painel/` ao Fastify (NPC-07, AC 7)
Proof: run web | ✔ NPC-07 AC7:

**C68** - `GET /painel` e as cinco ações `POST /painel/contatos/:id/*` respondem 404 no Fastify (NPC-07, AC 8)
Proof: run unit | ✔ NPC-07 AC8:

**C69** - `npm test`, `npm run typecheck` e `npm run build` terminam sem falha (NPC-07, AC 9)
Proof: `npm test && npm run typecheck && npm run build`

**C70** - `/painel/api/` sem sessão válida responde 401 em JSON, sem redirecionar (NPC-07, AC 10)
Proof: run web | ✔ NPC-07 AC10:

**C71** - As respostas de `/painel/api/` levam `Cache-Control: no-store` (NPC-07, AC 11)
Proof: run web | ✔ NPC-07 AC11:

**C72** - A imagem do worker não tem os pacotes `next`, `react` nem `playwright` (NPC-08, AC 1)
Proof: `docker build -q -f Dockerfile -t tl-worker . && docker run --rm --entrypoint sh tl-worker -c 'for p in next react playwright; do test ! -e node_modules/$p || exit 1; done'`

**C73** - A imagem do Next não tem dependências de desenvolvimento, `playwright` nem `typescript` (NPC-08, AC 2)
Proof: `docker build -q -f Dockerfile.web -t tl-web . && docker run --rm --entrypoint sh tl-web -c 'for d in node_modules web/node_modules; do for p in playwright typescript tsx drizzle-kit @types/node; do test ! -e $d/$p || exit 1; done; done'`

**C74** - O Compose de produção sobe worker e Next, sem porta publicada na API interna, e recria o Next sem reiniciar o worker (NPC-08, AC 3)
Proof: run web | ✔ NPC-08 AC3:

**C75** - O `Caddyfile` de produção leva `/painel` e `/painel/whatsapp` ao Next e o resto ao Fastify (NPC-08, AC 4)
Proof: run web | ✔ NPC-08 AC4:

**C76** - Sem `INTERNAL_API_TOKEN` o Compose de produção recusa subir o Next (NPC-08, AC 5)
Proof: run web | ✔ NPC-08 AC5:

**C77** - O README descreve a ordem: o worker, com a migração, antes do Next (NPC-08, AC 6)
Proof: `grep -q "antes do Next" README.md`

**C78** - Com o worker fora do ar e a lista aberta, a lista segue usável e o aviso de WhatsApp aparece na leitura seguinte (NPC-01, borda 1)
Proof: run web | ✔ NPC-EDGE 1:

**C79** - Sessão expirada com a lista aberta leva a `/login` na próxima ação ou consulta (NPC-07, borda 2)
Proof: run web | ✔ NPC-EDGE 2:

**C80** - Marcar numa aba e abrir o contato noutra mostra o estado atual ao reler a lista (NPC-02, borda 3)
Proof: run web | ✔ NPC-EDGE 3:

**C81** - Com cookies bloqueados a lista funciona sem lembrar os filtros (NPC-03, borda 4)
Proof: run web | ✔ NPC-EDGE 4:

---

## Handoff

The feature's live state, written as it happens - a compaction gives no warning.

**Settled mid-build:** 2026-12-02, usuário (pelo orquestrador): cada tarefa roda só os testes que ela afeta (`CLAUDE.md`), em vez do gate quick/full/build; a suíte inteira roda uma vez, depois da T38.
**Dispatched:** Batch 1 (Phase 1, T1-T6) at 2b86934 - returned; Batch 2 (Phase 2, T7-T13) at a0c67e4 - returned; Batch 3 (Phase 3, T14-T16) at 33cef55 - interrupted after T14; T14, T15 and T16 done inline; Batch 4 (Phase 4, T17-T25) at bc9622b - returned; Batch 5 (Phases 5-6, T26-T31) at 8230165 - returned; Batch 6 (Phase 7, T32-T38) at 0946493 - returned; Verifier and screens (round 1) at b744bbb - returned
**Walked:** 2026-12-02 - `npm run web:build` e `npx tsx /tmp/claude-1000/-home-milton-projetos-tracker/b9ab4583-62c2-4349-bfed-ad3d3fe7439b/scratchpad/walk.mts` na raiz: banco temporário (loja "Loja Teste" Baileys conectada com WhatsApp falso, alerta ligado, usuário loja), Next atrás do proxy do harness; abre /painel a 1280x900 e a 390x844 (página inteira) para contatos-desktop e contatos-mobile; a 390x844, clica no primeiro "Vendeu" para venda-mobile (só a janela visível)
