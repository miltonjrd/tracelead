# Dia a dia do /admin no Next Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/next-admin-daily/design.md`
**Status**: Approved
**Approved**: 2026-12-02 - user: "aprovo as tarefas. faça em subagentes e me dê antes uma estimativa de tempo para concluir"
**Build**: `npm run typecheck; npm run build; npm run web:build`
**Run unit**: `npx tsx --test --test-reporter=spec test/*.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/*.test.ts`

Cada teste leva no nome o id do critério (`NAD-02 AC8:`), que é a linha que a prova lê.

---

## Test Coverage Matrix

> Gerada do código e da spec. Diretrizes: `CLAUDE.md` (cada tarefa roda só os testes afetados; a suíte inteira no fim da feature).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Serviços e Fastify | integration | 1:1 com os critérios e casos de borda | `test/*.test.ts` | `npx tsx --test test/<arquivo>.test.ts` |
| Rotas, proxy, telas do Next e Caddy | e2e | Caminho feliz, borda e erro | `test/web/*.test.ts` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts` |

## Gate Check Commands

> Conforme `CLAUDE.md`: só os testes afetados pela tarefa.

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas com teste em `test/` | `npm run typecheck && npx tsx --test <arquivos afetados>` |
| Full | Tarefas com teste em `test/web/` | `npm run typecheck && npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 <arquivos afetados>` |
| Build | Fim da feature | `npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web` |

---

## Execution Plan

Fases em ordem; dentro de cada uma, as tarefas rodam em sequência.

### Phase 1: Serviços e worker

```
T1 → T2 → T3
```

### Phase 2: Base no Next

```
T3 → T4 → T5
```

### Phase 3: Lojas e relatório

```
T5 → T6 → T7 → T8
```

### Phase 4: Contatos, vendas e esperas

```
T8 → T9 → T10 → T11 → T12
```

---

## Task Breakdown

### T1: Dados das telas no serviço

**Status**: Done
**What**: Dados das telas no serviço
**Where**: `src/services/adminView.ts`
**Depends on**: None
**Requirement**: NAD-01

**Done when**:

- [x] Lojas, relatório, contatos, vendas, esperas e contagem prontos, com os textos de hoje
- [x] Teste cobre filtros, semana futura, 60 dias e loja única
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(admin): build the daily admin screens data in a service`

---

### T2: Gravações de loja e venda no serviço

**Status**: Done
**What**: Gravações de loja e venda no serviço
**Where**: `src/services/adminActions.ts`
**Depends on**: T1
**Requirement**: NAD-02

**Done when**:

- [x] Mensagens de hoje para nome, usuário, campo recusado, valor, data, hora e regra da venda; recusa não grava
- [x] O Fastify passa a usar o serviço
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `refactor(admin): move create store and sale validation to a service`

---

### T3: Comandos do worker na API interna

**Status**: Done
**What**: Comandos do worker na API interna
**Where**: `src/internalApi.ts`
**Depends on**: T2
**Requirement**: NAD-02

**Done when**:

- [x] `pausar`, `retomar` e `ignorar` com token; `server.ts` passa o `contentStore`; `web/lib/worker.ts` chama os três
- [x] Teste cobre token errado, loja e contato inexistentes
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(worker): pause, resume and ignore through the internal api`

---

### T4: Acesso de administrador no Next

**Status**: Done
**What**: Acesso de administrador no Next
**Where**: `web/proxy.ts`
**Depends on**: T3
**Requirement**: NAD-01

**Done when**:

- [x] Páginas redirecionam como `requireRole`; a API responde 401 sem dado
- [x] `adminFromRequest` em `web/lib/api.ts`
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): guard the admin paths`

---

### T5: Rotas de leitura e gravação do admin

**Status**: Done
**What**: Rotas de leitura e gravação do admin
**Where**: `web/app/admin/api/[...rota]/route.ts`
**Depends on**: T4
**Requirement**: NAD-02

**Done when**:

- [x] Rotas do design; `guardWrite` nas gravações; senha em resposta `no-store`
- [x] Cada rota testada no caminho feliz, na recusa e sem sessão
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add the admin json api`

---

### T6: Casca do admin e lista de lojas

**Status**: Done
**What**: Casca do admin e lista de lojas
**Where**: `web/app/admin/app.tsx`
**Depends on**: T5
**Requirement**: NAD-01

**Done when**:

- [x] Menu, navegação, skeleton, repetição e abandono; lista com Desativar/Reativar; 404 e redirecionamento de loja única
- [x] Telas `captures/lojas-desktop.png` e `captures/lojas-mobile.png`
- [x] Caddy e `NEXT_PATHS` passam `/admin` e `/admin/api/`; o GET do Fastify sai no mesmo commit
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the store list to next`

---

### T7: Nova loja e loja criada

**Status**: Done
**What**: Nova loja e loja criada
**Where**: `web/app/admin/new-store-view.tsx`
**Depends on**: T6
**Requirement**: NAD-02

**Done when**:

- [x] Telas `captures/novo-desktop.png`, `captures/novo-mobile.png`, `captures/criado-desktop.png`, `captures/criado-mobile.png`
- [x] Caddy passa `/admin/novo`; GET e POST do Fastify saem
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the new store screen to next`

---

### T8: Relatório semanal

**Status**: Done
**What**: Relatório semanal
**Where**: `web/app/admin/report-view.tsx`
**Depends on**: T7
**Requirement**: NAD-02

**Done when**:

- [x] Telas `captures/relatorio-desktop.png` e `captures/relatorio-mobile.png`
- [x] Caddy passa `/admin/c/:id`; a rota do Fastify sai
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the weekly report to next`

---

### T9: Contatos do admin

**Status**: Done
**What**: Contatos do admin
**Where**: `web/app/admin/contacts-view.tsx`
**Depends on**: T8
**Requirement**: NAD-02

**Done when**:

- [x] Telas `captures/contatos-desktop.png` e `captures/contatos-mobile.png`
- [x] Caddy passa `/contatos`; GET e POSTs do Fastify saem
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the admin contacts to next`

---

### T10: Vendas do admin

**Status**: Done
**What**: Vendas do admin
**Where**: `web/app/admin/sales-view.tsx`
**Depends on**: T9
**Requirement**: NAD-02

**Done when**:

- [x] Telas `captures/vendas-desktop.png` e `captures/vendas-mobile.png`; máscara do valor como hoje
- [x] Caddy passa `/vendas`; GET e POSTs do Fastify saem
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the admin sales to next`

---

### T11: Sem resposta do admin

**Status**: Done
**What**: Sem resposta do admin
**Where**: `web/app/admin/waiting-view.tsx`
**Depends on**: T10
**Requirement**: NAD-02

**Done when**:

- [x] Telas `captures/sem-resposta-desktop.png` e `captures/sem-resposta-mobile.png`
- [x] Lista e contagem a cada 30 s, sem som
- [x] Caddy passa `/admin/sem-resposta`; a página do Fastify sai e `/estado` fica
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the admin unanswered list to next`

---

### T12: Navegação entre as telas migradas

**Status**: Done
**What**: Navegação entre as telas migradas
**Where**: `test/web/adminNavigation.test.ts`
**Depends on**: T11
**Requirement**: NAD-02

**Done when**:

- [x] Percorre as telas com voltar e avançar sem nenhum evento `load`; rede desligada e sessão vencida
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `test(web): walk the admin screens without reloading`

---

## Checks

**C1** - WHEN o gestor abre a lista de lojas em `/admin?todos=1` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/lojas-desktop.png` (NAD-01, AC 1)
Proof: browser captures/lojas-desktop.running.png

**C2** - WHEN o gestor abre a lista de lojas em `/admin?todos=1` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/lojas-mobile.png` (NAD-01, AC 2)
Proof: browser captures/lojas-mobile.running.png

**C3** - WHEN o gestor abre o formulário em `/admin/novo` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/novo-desktop.png` (NAD-01, AC 3)
Proof: browser captures/novo-desktop.running.png

**C4** - WHEN o gestor abre o formulário em `/admin/novo` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/novo-mobile.png` (NAD-01, AC 4)
Proof: browser captures/novo-mobile.running.png

**C5** - WHEN o gestor abre o resultado de "Criar cliente" com usuário preenchido a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/criado-desktop.png` (NAD-01, AC 5)
Proof: browser captures/criado-desktop.running.png

**C6** - WHEN o gestor abre o resultado de "Criar cliente" com usuário preenchido a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/criado-mobile.png` (NAD-01, AC 6)
Proof: browser captures/criado-mobile.running.png

**C7** - WHEN o gestor abre o relatório em `/admin/c/:id` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/relatorio-desktop.png` (NAD-01, AC 7)
Proof: browser captures/relatorio-desktop.running.png

**C8** - WHEN o gestor abre o relatório em `/admin/c/:id` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/relatorio-mobile.png` (NAD-01, AC 8)
Proof: browser captures/relatorio-mobile.running.png

**C9** - WHEN o gestor abre os contatos em `/admin/c/:id/contatos` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/contatos-desktop.png` (NAD-01, AC 9)
Proof: browser captures/contatos-desktop.running.png

**C10** - WHEN o gestor abre os contatos em `/admin/c/:id/contatos` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/contatos-mobile.png` (NAD-01, AC 10)
Proof: browser captures/contatos-mobile.running.png

**C11** - WHEN o gestor abre as vendas em `/admin/c/:id/vendas` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/vendas-desktop.png` (NAD-01, AC 11)
Proof: browser captures/vendas-desktop.running.png

**C12** - WHEN o gestor abre as vendas em `/admin/c/:id/vendas` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/vendas-mobile.png` (NAD-01, AC 12)
Proof: browser captures/vendas-mobile.running.png

**C13** - WHEN o gestor abre a página `/admin/sem-resposta` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/sem-resposta-desktop.png` (NAD-01, AC 13)
Proof: browser captures/sem-resposta-desktop.running.png

**C14** - WHEN o gestor abre a página `/admin/sem-resposta` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/sem-resposta-mobile.png` (NAD-01, AC 14)
Proof: browser captures/sem-resposta-mobile.running.png

**C15** - WHEN o Next serve uma dessas telas THEN o Next SHALL mostrar o menu com os mesmos itens, ordem, destinos, item marcado e contagem de "Sem resposta" de hoje (NAD-01, AC 15)
Proof: run web | ✔ NAD-01 AC15:

**C16** - IF quem pede uma dessas telas ou a sua API não tem sessão de administrador THEN o sistema SHALL recusar com o mesmo destino de hoje, sem devolver dado de loja (NAD-01, AC 16)
Proof: run web | ✔ NAD-01 AC16:

**C17** - IF o endereço traz uma loja que não existe THEN o Next SHALL responder 404 com a lista de clientes (NAD-01, AC 17)
Proof: run web | ✔ NAD-01 AC17:

**C18** - WHEN existe uma só loja e o gestor abre `/admin` sem `todos` THEN o Next SHALL redirecionar para o relatório dela (NAD-01, AC 18)
Proof: run web | ✔ NAD-01 AC18:

**C19** - The Next SHALL obter lojas, relatório, contatos, vendas e esperas pelas regras de `src/services`, sem repeti-las no código do Next (NAD-01, AC 19)
Proof: run unit | ✔ NAD-01 AC19:

**C20** - WHEN o gestor usa um link entre telas migradas THEN o Next SHALL mostrar a tela sem recarregar e SHALL atualizar o endereço e o item marcado do menu (NAD-02, AC 1)
Proof: run web | ✔ NAD-02 AC1:

**C21** - WHEN o gestor usa "← Anterior" ou "Próxima →" no relatório THEN o Next SHALL mostrar a semana sem recarregar e SHALL pôr `semana` no endereço (NAD-02, AC 2)
Proof: run web | ✔ NAD-02 AC2:

**C22** - WHEN o gestor usa "Sem origem" ou "Todos (60 dias)" THEN o Next SHALL mostrar a lista sem recarregar e SHALL pôr `filtro` no endereço (NAD-02, AC 3)
Proof: run web | ✔ NAD-02 AC3:

**C23** - WHEN o gestor usa voltar ou avançar THEN o Next SHALL mostrar a tela do endereço sem recarregar (NAD-02, AC 4)
Proof: run web | ✔ NAD-02 AC4:

**C24** - WHILE uma leitura de tela, filtro ou semana não chegou o Next SHALL mostrar um skeleton no lugar do conteúdo, mantendo o menu usável (NAD-02, AC 5)
Proof: run web | ✔ NAD-02 AC5:

**C25** - IF uma leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton, sem mensagem, e SHALL repetir a cada 5 segundos até conseguir (NAD-02, AC 6)
Proof: run web | ✔ NAD-02 AC6:

**C26** - WHEN o gestor escolhe outro destino enquanto uma leitura está pendente THEN o Next SHALL abandonar a anterior e mostrar só o último (NAD-02, AC 7)
Proof: run web | ✔ NAD-02 AC7:

**C27** - WHEN o gestor usa "Salvar" na origem de um contato THEN o Next SHALL gravar, reler a lista do filtro atual e mostrar “Origem atualizada.” (NAD-02, AC 8)
Proof: run web | ✔ NAD-02 AC8:

**C28** - WHEN o gestor confirma "Ignorar contato" THEN o Next SHALL apagar o registrado da conversa, como hoje, e mostrar “Contato ignorado: a conversa foi apagada e o número não será mais registrado.” (NAD-02, AC 9)
Proof: run web | ✔ NAD-02 AC9:

**C29** - WHEN o gestor usa "Salvar" numa venda com dados válidos THEN o Next SHALL gravar e mostrar “Venda atualizada.” (NAD-02, AC 10)
Proof: run web | ✔ NAD-02 AC10:

**C30** - IF o valor, a data, a hora ou a regra da venda é inválida THEN o Next SHALL mostrar a mesma mensagem de erro de hoje, manter o digitado e gravar nada (NAD-02, AC 11)
Proof: run web | ✔ NAD-02 AC11:

**C31** - WHEN o gestor confirma "Excluir" uma venda THEN o Next SHALL excluí-la, tirá-la da lista e mostrar “Venda excluída.” (NAD-02, AC 12)
Proof: run web | ✔ NAD-02 AC12:

**C32** - WHEN o gestor usa "Desativar" ou "Reativar" THEN o Next SHALL mudar a loja, com o mesmo efeito de hoje sobre acessos, rastreio e conexão do WhatsApp, e atualizar a lista (NAD-02, AC 13)
Proof: run web | ✔ NAD-02 AC13:

**C33** - IF o worker não responde ao desativar ou reativar THEN o Next SHALL mostrar a mensagem de falha de gravação e a lista SHALL mostrar o estado gravado (NAD-02, AC 14)
Proof: run web | ✔ NAD-02 AC14:

**C34** - WHEN o gestor usa "Criar cliente" com dados válidos THEN o Next SHALL criar a loja e, com usuário, mostrar uma única vez a senha provisória, em resposta sem cache (NAD-02, AC 15)
Proof: run web | ✔ NAD-02 AC15:

**C35** - IF o nome falta, o usuário já existe ou um campo é recusado THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o digitado e criar nada (NAD-02, AC 16)
Proof: run web | ✔ NAD-02 AC16:

**C36** - IF uma gravação falha por rede ou erro do servidor THEN o Next SHALL manter a tela e mostrar “Não deu para salvar. Confira a conexão e toque de novo.” (NAD-02, AC 17)
Proof: run web | ✔ NAD-02 AC17:

**C37** - WHILE uma gravação está pendente o Next SHALL impedir um segundo envio do mesmo controle (NAD-02, AC 18)
Proof: run web | ✔ NAD-02 AC18:

**C38** - IF a sessão não vale mais numa leitura ou gravação THEN o Next SHALL mandar para `/login` (NAD-02, AC 19)
Proof: run web | ✔ NAD-02 AC19:

**C39** - WHILE a página "Sem resposta" ou o menu está aberto o Next SHALL atualizar a lista e a contagem no mesmo intervalo de hoje, sem som (NAD-02, AC 20)
Proof: run web | ✔ NAD-02 AC20:

---

## Handoff

**Settled mid-build:** none
**Dispatched:** lote 1 (T1-T5) returned, 626df2a; lote 2 (T6-T12) returned, f23af95; Verifier e telas (rodada 1) em c01da80
**Walked:** 2026-12-02, build de produção do Next atrás do proxy de teste com o Fastify e a API interna, banco temporário com os dados das capturas (`npx tsx /tmp/claude-1000/-home-milton-projetos-tracker/f4925d41-e101-4be6-8196-eb6f6d8fe85b/scratchpad/walk/walk.mts`, depois de `npm run web:build`). Login `admin` / `teste-1234`. As 14 imagens são janelas de 1280×800 e 390×844. Contra o Fastify de e5d3b80 sobre o mesmo banco, 12 são idênticas pixel a pixel; as duas `criado` diferem só na chave do snippet, no usuário e na senha. Contra as capturas mudam só os dados que dependem da hora (datas, horas, números do relatório e a ordem de "Por origem").
- Telas: `/admin?todos=1`, `/admin/novo`, "Criar cliente" com nome `Loja Nova` e usuário, `/admin/c/1`, `/admin/c/1/contatos`, `/admin/c/1/vendas`, `/admin/sem-resposta`
- Usar sem recarregar (1280×800, nenhum evento `load`): Desativar e Reativar a Loja Vazia; Loja Demo e "← Anterior" (`?semana=` no endereço); Salvar origem ("Origem atualizada."); Ignorar contato com a confirmação; Salvar venda ("Venda atualizada."); Excluir venda (26 para 25); sem rede, Contatos ficou no skeleton sem mensagem e chegou sozinho com a rede de volta; Sem resposta e voltar; "Criar cliente" com usuário repetido mostrou "Esse usuário já existe."
- O banco de desenvolvimento (`data/tracker.db`) não foi tocado: para abrir os estados, rodar o script acima
