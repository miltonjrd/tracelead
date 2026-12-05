# O resto do /admin no Next Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/next-admin-rest/design.md`
**Status**: Done
**Approved**: 2026-12-03 - user: "Aprovo, com sub agentes /ausente"
**Build**: `npm run typecheck; npm run build; npm run web:build`
**Run unit**: `npx tsx --test --test-reporter=spec test/*.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/*.test.ts`

Cada teste leva no nome o id do critério (`NAR-04 AC1:`), que é a linha que a prova lê.

---

## Test Coverage Matrix

> Gerada do código e da spec. Diretrizes: `CLAUDE.md` (cada tarefa roda só os testes afetados; a suíte inteira no fim da feature).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Serviços, worker e Fastify | integration | 1:1 com os critérios e casos de borda | `test/*.test.ts` | `npx tsx --test test/<arquivo>.test.ts` |
| Rotas, telas do Next, CSS e Caddy | e2e | Caminho feliz, borda e erro | `test/web/*.test.ts` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts` |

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
T1 → T2 → T3 → T4
```

### Phase 2: API do Next

```
T4 → T5 → T6
```

### Phase 3: Operação e relatórios

```
T6 → T7 → T8 → T9 → T10 → T11
```

### Phase 4: Conversas

```
T11 → T12 → T13 → T14
```

### Phase 5: Fechamento

```
T14 → T15 → T16
```

---

## Task Breakdown

### T1: Exportações e Sistema nos serviços

**What**: Exportações e Sistema nos serviços
**Where**: `src/services/adminSystemView.ts`
**Depends on**: None
**Requirement**: NAR-03

**Done when**:

- [x] Dados prontos das duas telas, com os textos de hoje e segredos só como booleano
- [x] O Fastify passa a usar o serviço
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(admin): build the exports and system data in a service`

---

### T2: Atendimento, Leituras e Opções nos serviços

**What**: Atendimento, Leituras e Opções nos serviços
**Where**: `src/services/analysisView.ts`
**Depends on**: T1
**Requirement**: NAR-05

**Done when**:

- [x] Período (com a data invertida), relatórios e opções prontos; `resolvePeriod` sai da rota
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(admin): build the analysis screens data in a service`

---

### T3: Conversas, amostra e ficha nos serviços

**What**: Conversas, amostra e ficha nos serviços
**Where**: `src/services/conversationScreens.ts`
**Depends on**: T2
**Requirement**: NAR-04

**Done when**:

- [x] Lista, amostra por ids (sem as que sumiram, na ordem), ficha e leitura do formulário
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(admin): build the conversation screens data in a service`

---

### T4: Comandos novos na API interna

**What**: Comandos novos na API interna
**Where**: `src/internalApi.ts`
**Depends on**: T3
**Requirement**: NAR-04

**Done when**:

- [x] Conversa, limpar, ignorar por conversa, salvar análise, backup, gasto e motivos de saúde, com token e `no-store`
- [x] `web/lib/worker.ts` chama todos; backup e gasto com limite de 120 s
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(worker): conversations and system commands through the internal api`

---

### T5: Rotas de Exportações e Sistema no Next

**What**: Rotas de Exportações e Sistema no Next
**Where**: `web/app/admin/api/[...rota]/route.ts`
**Depends on**: T4
**Requirement**: NAR-03

**Done when**:

- [x] Leitura e gravação, com caminho feliz, recusa, worker fora e sem sessão
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): exports and system api`

---

### T6: Rotas de análise e conversas no Next

**What**: Rotas de análise e conversas no Next
**Where**: `web/app/admin/api/[...rota]/route.ts`
**Depends on**: T5
**Requirement**: NAR-04

**Done when**:

- [x] Atendimento, Leituras, Conversas, ficha e Opções, com caminho feliz, recusa, 404 e sem sessão
- [x] Nenhum texto de conversa em log
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): analysis and conversations api`

---

### T7: Tela Exportações

**What**: Tela Exportações
**Where**: `web/app/admin/exports-view.tsx`
**Depends on**: T6
**Requirement**: NAR-03

**Done when**:

- [x] `captures/exportacoes-desktop.png` e `captures/exportacoes-mobile.png`
- [x] Caddy passa a rota; a tela e os POSTs saem do Fastify; o CSV fica
- [x] Skeleton, repetição, abandono, falha de gravação, envio único e login provados nesta tela
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move exports to next`

---

### T8: Tela Sistema

**What**: Tela Sistema
**Where**: `web/app/admin/system-view.tsx`
**Depends on**: T7
**Requirement**: NAR-03

**Done when**:

- [x] `captures/sistema-desktop.png` e `captures/sistema-mobile.png`
- [x] Caddy passa a rota; a versão do Fastify sai
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the system screen to next`

---

### T9: Tela Atendimento

**What**: Tela Atendimento
**Where**: `web/app/admin/attendance-view.tsx`
**Depends on**: T8
**Requirement**: NAR-02

**Done when**:

- [x] `captures/atendimento-desktop.png` e `captures/atendimento-mobile.png`
- [x] Caddy passa a rota; a versão do Fastify sai
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move attendance to next`

---

### T10: Tela Leituras

**What**: Tela Leituras
**Where**: `web/app/admin/readings-view.tsx`
**Depends on**: T9
**Requirement**: NAR-02

**Done when**:

- [x] `captures/leituras-desktop.png` e `captures/leituras-mobile.png`
- [x] Caddy passa a rota; a versão do Fastify sai
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move readings to next`

---

### T11: Tela Opções da ficha

**What**: Tela Opções da ficha
**Where**: `web/app/admin/options-view.tsx`
**Depends on**: T10
**Requirement**: NAR-05

**Done when**:

- [x] `captures/opcoes-desktop.png` e `captures/opcoes-mobile.png`
- [x] Caddy passa a rota; a tela e os POSTs saem do Fastify
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the reading options to next`

---

### T12: Tela Conversas com amostra

**What**: Tela Conversas com amostra
**Where**: `web/app/admin/conversations-view.tsx`
**Depends on**: T11
**Requirement**: NAR-04

**Done when**:

- [x] `captures/conversas-desktop.png` e `captures/conversas-mobile.png`
- [x] Amostra mantida ao voltar e recarregar
- [x] Caddy passa a rota; a versão do Fastify sai
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the conversation list to next`

---

### T13: Tela da conversa

**What**: Tela da conversa
**Where**: `web/app/admin/conversation-view.tsx`
**Depends on**: T12
**Requirement**: NAR-04

**Done when**:

- [x] `captures/conversa-desktop.png` e `captures/conversa-mobile.png`
- [x] Ficha, paginação, limpar, ignorar; áudio continua ao salvar
- [x] Caddy passa a rota (o áudio fica no Fastify); a tela e os POSTs saem
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the conversation to next`

---

### T14: Aviso de ficha não salva

**What**: Aviso de ficha não salva
**Where**: `web/app/admin/app.tsx`
**Depends on**: T13
**Requirement**: NAR-04

**Done when**:

- [x] Link, menu, voltar, avançar, recarregar e fechar; cancelar mantém endereço e preenchido
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): warn before leaving an unsaved reading note`

---

### T15: Sobras do /admin no Fastify

**What**: Sobras do /admin no Fastify
**Where**: `src/routes/adminKit.ts`
**Depends on**: T14
**Requirement**: NAR-01

**Done when**:

- [x] Saem os POSTs Desativar/Reativar, a lista e o menu antigos; ficam estado de espera, CSV e áudio
- [x] Menu, acesso, 404 e `no-store` provados em todas as telas
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `refactor(admin): drop the old admin screens from fastify`

---

### T16: Conserto de largura (AD-004)

**What**: Conserto de largura (AD-004)
**Where**: `public/app.css`
**Depends on**: T15
**Requirement**: NAR-01

**Done when**:

- [x] Sistema, Conversas, ficha, Novo cliente e Vendas dentro de 390 px; ficha dentro de 1280 px
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `fix(admin): keep admin screens inside the window`

---

## Checks

**C1** - WHEN o gestor abre Exportações em `/admin/c/:id/exportacoes` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/exportacoes-desktop.png` (NAR-01, AC 1)
Proof: browser captures/exportacoes-desktop.running.png

**C2** - WHEN o gestor abre Exportações em `/admin/c/:id/exportacoes` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/exportacoes-mobile.png` (NAR-01, AC 2)
Proof: browser captures/exportacoes-mobile.running.png

**C3** - WHEN o gestor abre Sistema em `/admin/c/:id/sistema` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/sistema-desktop.png` (NAR-01, AC 3)
Proof: browser captures/sistema-desktop.running.png

**C4** - WHEN o gestor abre Sistema em `/admin/c/:id/sistema` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/sistema-mobile.png` (NAR-01, AC 4)
Proof: browser captures/sistema-mobile.running.png

**C5** - WHEN o gestor abre Atendimento em `/admin/c/:id/atendimento` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/atendimento-desktop.png` (NAR-01, AC 5)
Proof: browser captures/atendimento-desktop.running.png

**C6** - WHEN o gestor abre Atendimento em `/admin/c/:id/atendimento` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/atendimento-mobile.png` (NAR-01, AC 6)
Proof: browser captures/atendimento-mobile.running.png

**C7** - WHEN o gestor abre Conversas em `/admin/c/:id/conversas` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversas-desktop.png` (NAR-01, AC 7)
Proof: browser captures/conversas-desktop.running.png

**C8** - WHEN o gestor abre Conversas em `/admin/c/:id/conversas` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversas-mobile.png` (NAR-01, AC 8)
Proof: browser captures/conversas-mobile.running.png

**C9** - WHEN o gestor abre a ficha da conversa em `/admin/c/:id/conversas/:conversa` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversa-desktop.png` (NAR-01, AC 9)
Proof: browser captures/conversa-desktop.running.png

**C10** - WHEN o gestor abre a ficha da conversa em `/admin/c/:id/conversas/:conversa` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversa-mobile.png` (NAR-01, AC 10)
Proof: browser captures/conversa-mobile.running.png

**C11** - WHEN o gestor abre Leituras em `/admin/c/:id/leituras` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/leituras-desktop.png` (NAR-01, AC 11)
Proof: browser captures/leituras-desktop.running.png

**C12** - WHEN o gestor abre Leituras em `/admin/c/:id/leituras` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/leituras-mobile.png` (NAR-01, AC 12)
Proof: browser captures/leituras-mobile.running.png

**C13** - WHEN o gestor abre Opções da ficha em `/admin/c/:id/leituras/opcoes` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/opcoes-desktop.png` (NAR-01, AC 13)
Proof: browser captures/opcoes-desktop.running.png

**C14** - WHEN o gestor abre Opções da ficha em `/admin/c/:id/leituras/opcoes` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/opcoes-mobile.png` (NAR-01, AC 14)
Proof: browser captures/opcoes-mobile.running.png

**C15** - WHILE a janela tem 390 px o Next SHALL manter campos, cartões e botões de Sistema, Conversas, ficha, Novo cliente e Vendas dentro da largura, sem sobreposição e sem rolagem horizontal da página (NAR-01, AC 15)
Proof: run web | ✔ NAR-01 AC15:

**C16** - WHILE a janela tem 390 px o Next SHALL rolar uma tabela mais larga que a tela dentro do próprio quadro (NAR-01, AC 16)
Proof: run web | ✔ NAR-01 AC16:

**C17** - WHILE a janela tem 1280 px o Next SHALL manter a coluna lateral da ficha dentro da largura, com margem à direita e sem rolagem horizontal da página (NAR-01, AC 17)
Proof: run web | ✔ NAR-01 AC17:

**C18** - WHEN o Next serve uma dessas telas THEN o Next SHALL mostrar o menu com os mesmos itens, ordem, destinos, item marcado e contagem de "Sem resposta" de hoje (NAR-01, AC 18)
Proof: run web | ✔ NAR-01 AC18:

**C19** - WHILE a loja está num modo ou estado sem dados (registro desligado, loja fora de “Conteúdo”, sem arquivo, sem execução, sem ficha, filtro vazio, WhatsApp em Cloud API) o Next SHALL mostrar os mesmos textos e quadros que o Fastify mostra hoje (NAR-01, AC 19)
Proof: run web | ✔ NAR-01 AC19:

**C20** - IF quem pede uma dessas telas, a sua API, um CSV ou um áudio não tem sessão de administrador THEN o sistema SHALL recusar com o mesmo destino de hoje, sem devolver dado de loja (NAR-01, AC 20)
Proof: run web | ✔ NAR-01 AC20:

**C21** - IF o endereço traz uma loja ou conversa que não existe, ou de outra loja, THEN o Next SHALL responder 404 sem devolver dado de conversa (NAR-01, AC 21)
Proof: run web | ✔ NAR-01 AC21:

**C22** - The Next SHALL obter os dados e aplicar as regras dessas telas pelos serviços de `src/services`, sem repeti-las no código do Next (NAR-01, AC 22)
Proof: run unit | ✔ NAR-01 AC22:

**C23** - The sistema SHALL entregar texto de conversa e áudio só em respostas sem cache e nunca escrevê-los em log (NAR-01, AC 23)
Proof: run web | ✔ NAR-01 AC23:

**C24** - WHEN o gestor usa um link ou item de menu entre telas do `/admin` THEN o Next SHALL mostrar a tela sem recarregar e SHALL atualizar o endereço e o item marcado (NAR-02, AC 1)
Proof: run web | ✔ NAR-02 AC1:

**C25** - WHEN o gestor usa um atalho de período, "Ver", "Filtrar", "Limpar filtros", "Sortear conversas", a paginação ou voltar e avançar THEN o Next SHALL mostrar o resultado sem recarregar e SHALL manter no endereço o que foi pedido (NAR-02, AC 2)
Proof: run web | ✔ NAR-02 AC2:

**C26** - IF a data inicial vem depois da final em Atendimento ou Leituras THEN o Next SHALL mostrar “A data inicial vem depois da final. Mostrando os últimos 30 dias.” com esse período (NAR-02, AC 3)
Proof: run web | ✔ NAR-02 AC3:

**C27** - WHILE uma leitura não chegou o Next SHALL mostrar um skeleton no lugar do conteúdo, mantendo o menu usável (NAR-02, AC 4)
Proof: run web | ✔ NAR-02 AC4:

**C28** - IF uma leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton e repetir a cada 5 segundos até conseguir (NAR-02, AC 5)
Proof: run web | ✔ NAR-02 AC5:

**C29** - WHEN o gestor escolhe outro destino com uma leitura pendente THEN o Next SHALL mostrar só o último (NAR-02, AC 6)
Proof: run web | ✔ NAR-02 AC6:

**C30** - IF uma gravação falha por rede ou erro do servidor THEN o Next SHALL manter a tela e o digitado e mostrar “Não deu para salvar. Confira a conexão e toque de novo.” sem repetir sozinho (NAR-02, AC 7)
Proof: run web | ✔ NAR-02 AC7:

**C31** - WHILE uma gravação está pendente o Next SHALL impedir um segundo envio do mesmo controle (NAR-02, AC 8)
Proof: run web | ✔ NAR-02 AC8:

**C32** - IF a sessão não vale mais numa leitura ou gravação THEN o Next SHALL mandar para `/login` (NAR-02, AC 9)
Proof: run web | ✔ NAR-02 AC9:

**C33** - WHEN o gestor usa "Gerar arquivo" com conversões prontas THEN o Next SHALL gerar o CSV, atualizar contagens e lista e mostrar “Arquivo gerado. Baixe e envie no Google Ads.” (NAR-03, AC 1)
Proof: run web | ✔ NAR-03 AC1:

**C34** - IF não há nada pronto quando o pedido chega THEN o Next SHALL mostrar “Não há nada pronto para exportar.” sem criar arquivo (NAR-03, AC 2)
Proof: run web | ✔ NAR-03 AC2:

**C35** - WHEN o gestor usa o nome de um arquivo THEN o sistema SHALL baixar o mesmo CSV de hoje, com o mesmo nome (NAR-03, AC 3)
Proof: run web | ✔ NAR-03 AC3:

**C36** - WHEN o gestor usa "Marcar importado" THEN o Next SHALL marcar o arquivo e mostrar “Arquivo marcado como importado.” (NAR-03, AC 4)
Proof: run web | ✔ NAR-03 AC4:

**C37** - WHEN o gestor usa "Salvar" na análise de conversas com dados válidos THEN o Next SHALL gravar com o mesmo efeito de hoje e mostrar a mesma mensagem de sucesso, inclusive a de conteúdo apagado (NAR-03, AC 5)
Proof: run web | ✔ NAR-03 AC5:

**C38** - IF a análise de conversas é recusada THEN o Next SHALL mostrar a mesma mensagem de erro de hoje, manter o digitado e gravar nada (NAR-03, AC 6)
Proof: run web | ✔ NAR-03 AC6:

**C39** - WHEN o gestor usa "Salvar" na configuração do Google Ads THEN o Next SHALL gravar, esvaziar os campos secretos e mostrar “Configuração do Google Ads salva.” (NAR-03, AC 7)
Proof: run web | ✔ NAR-03 AC7:

**C40** - The sistema SHALL NOT devolver ao navegador o valor de um segredo do Google Ads salvo (NAR-03, AC 8)
Proof: run web | ✔ NAR-03 AC8:

**C41** - WHEN o gestor usa "Voltar ao padrão do servidor" THEN o Next SHALL remover a configuração própria e mostrar “Configuração própria removida; o cliente volta a usar o padrão do servidor.” (NAR-03, AC 9)
Proof: run web | ✔ NAR-03 AC9:

**C42** - WHEN o gestor usa "Desconectar" no WhatsApp THEN o Next SHALL desconectar a loja, mostrar o estado novo e “WhatsApp desconectado.” (NAR-03, AC 10)
Proof: run web | ✔ NAR-03 AC10:

**C43** - WHEN o gestor usa "Fazer backup agora" ou "Sincronizar agora" e a execução termina bem THEN o Next SHALL atualizar a tabela e mostrar “Concluído. Veja o resultado na tabela.” (NAR-03, AC 11)
Proof: run web | ✔ NAR-03 AC11:

**C44** - IF a execução falha THEN o Next SHALL atualizar a tabela e mostrar “Falhou. Veja o detalhe na tabela.” (NAR-03, AC 12)
Proof: run web | ✔ NAR-03 AC12:

**C45** - WHEN uma ação de Sistema termina THEN o Next SHALL manter o digitado e não salvo nos outros formulários da tela (NAR-03, AC 13)
Proof: run web | ✔ NAR-03 AC13:

**C46** - WHEN o gestor usa "Salvar ficha" com dados válidos THEN o Next SHALL gravar sem recarregar, atualizar nota e data e mostrar “Ficha salva.” (NAR-04, AC 1)
Proof: run web | ✔ NAR-04 AC1:

**C47** - IF a ficha é recusada THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o preenchido e gravar nada (NAR-04, AC 2)
Proof: run web | ✔ NAR-04 AC2:

**C48** - WHEN o gestor salva a ficha com um áudio tocando THEN o Next SHALL deixar o áudio continuar (NAR-04, AC 3)
Proof: run web | ✔ NAR-04 AC3:

**C49** - WHEN o gestor usa o player de um áudio THEN o sistema SHALL tocar e permitir avançar o áudio, como hoje (NAR-04, AC 4)
Proof: run web | ✔ NAR-04 AC4:

**C50** - WHEN o gestor usa "↑ Mensagens anteriores" ou "↓ Mensagens mais recentes" THEN o Next SHALL trocar as mensagens sem recarregar e manter o preenchido e não salvo na ficha, sem aviso (NAR-04, AC 5)
Proof: run web | ✔ NAR-04 AC5:

**C51** - IF a ficha tem mudança não salva e o gestor usa um link, o menu, voltar ou avançar para sair da conversa THEN o Next SHALL perguntar “Sair sem salvar a ficha?” e só sair se confirmado (NAR-04, AC 6)
Proof: run web | ✔ NAR-04 AC6:

**C52** - IF a ficha tem mudança não salva e o gestor recarrega ou fecha a aba THEN o navegador SHALL mostrar o aviso próprio de saída (NAR-04, AC 7)
Proof: run web | ✔ NAR-04 AC7:

**C53** - WHEN o gestor confirma "Limpar conversa" THEN o Next SHALL apagar texto e áudios, manter a tela com o preenchido na ficha e mostrar “Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.” (NAR-04, AC 8)
Proof: run web | ✔ NAR-04 AC8:

**C54** - WHEN o gestor confirma "Ignorar contato" THEN o Next SHALL apagar a conversa, ir para Conversas sem perguntar sobre a ficha e mostrar “Contato ignorado: a conversa foi apagada e o número não será mais registrado.” (NAR-04, AC 9)
Proof: run web | ✔ NAR-04 AC9:

**C55** - IF o gestor cancela "Limpar conversa" ou "Ignorar contato" THEN o Next SHALL NOT apagar nada (NAR-04, AC 10)
Proof: run web | ✔ NAR-04 AC10:

**C56** - WHEN o gestor volta a Conversas de uma conversa sorteada, por voltar ou por "← Conversas", ou recarrega o sorteio, THEN o Next SHALL mostrar a mesma amostra, na mesma ordem, com a coluna Ficha atualizada (NAR-04, AC 11)
Proof: run web | ✔ NAR-04 AC11:

**C57** - WHEN o gestor usa "Sortear conversas" de novo THEN o Next SHALL sortear outra amostra pelo filtro atual (NAR-04, AC 12)
Proof: run web | ✔ NAR-04 AC12:

**C58** - IF uma conversa da amostra deixou de existir THEN o Next SHALL mostrar a amostra sem ela (NAR-04, AC 13)
Proof: run web | ✔ NAR-04 AC13:

**C59** - WHEN o gestor usa "Adicionar" ou "Renomear" com um nome válido THEN o Next SHALL gravar sem recarregar e mostrar “Item adicionado.” ou “Item renomeado.” (NAR-05, AC 1)
Proof: run web | ✔ NAR-05 AC1:

**C60** - WHEN o gestor usa "Ocultar" num item em uso THEN o Next SHALL pedir a mesma confirmação de hoje antes de ocultar (NAR-05, AC 2)
Proof: run web | ✔ NAR-05 AC2:

**C61** - WHEN o gestor usa "Ocultar" ou "Mostrar de novo" e a ação vale THEN o Next SHALL atualizar a lista e mostrar “Item oculto. As fichas já feitas continuam com ele.” ou “Item de volta nas novas fichas.” (NAR-05, AC 3)
Proof: run web | ✔ NAR-05 AC3:

**C62** - IF a ação numa opção é recusada THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o digitado e gravar nada (NAR-05, AC 4)
Proof: run web | ✔ NAR-05 AC4:

**C63** - WHEN uma ação de opção termina THEN o Next SHALL manter o digitado e não salvo nos outros campos (NAR-05, AC 5)
Proof: run web | ✔ NAR-05 AC5:

**C64** - WHEN uma gravação de Sistema (configuração do Google Ads ou análise de conversas) ou de Opções da ficha termina THEN o Next SHALL manter o que foi digitado depois do envio no mesmo formulário (NAR-06, AC 1)
Proof: run web | ✔ NAR-06 AC1:

---

## Handoff

**Settled mid-build:** "Decisoes: faz suas recomendações": corrigir a resposta fora de ordem em Opções; estabilizar NPC-EDGE 2 sem afrouxar; consertar a sobreposição a 1280 px (AD-005); refazer as três capturas (AD-005). NAR-06 AC1 aprovado depois: "Aprovo NAR-06 AC1". "Corrige o risco de resposta fora de ordem": Vendas e Clientes.
**Dispatched:** correção pós-decisões em 1881edb returned (até 68afd08); lote 1 (T1-T6) returned; lote 2 (T7-T11) returned; lote 3 (T12-T16) em a52f54f returned; percurso returned; Verifier e telas rodada 1 em 364d00e
**Walked:** 2026-12-03, em b4b3902, com `npm run web:build`, Playwright (Chromium) e cliques, sobre a montagem de `test/web/adminHarness.ts` (`startAdmin`: worker, Next de produção, Fastify e o proxy no lugar do Caddy; banco e conteúdo temporários; `./data` intocado). Cinco stories percorridas, nenhum defeito encontrado, nenhum erro de página.

- Como chegar: `startAdmin()`; na loja do seed, modo `baileys`, análise `content` autorizada por `admin` há 9 dias, phone number id `PNID-1`, Customer ID `1234567890`; quatro conversas por `processUpsert` (Maria Souza, João Lima, Carla Dias, Pedro Alves; a última sem resposta, as outras com um áudio de 8 s), a 2, 28, 54 e 80 h de agora; cliques de anúncio para três (o terceiro sem gclid), um arquivo de lead importado e outro aguardando; ficha nas duas primeiras; execuções `backup` ok, `ad_spend` com `invalid_grant` e `retention` ok. Entrar em `/login` como `admin` / `admin-pass-123`; com uma só loja cai em `/admin/c/1`, e as telas estão no menu (Opções da ficha pelo botão em Conversas; a ficha pelo nome na lista, Maria Souza nas fotos). Não ficou banco de desenvolvimento: os dados são recriados por esse roteiro.
- As telas no Next: as sete a 1280x800 e 390x844 (`captures/*.running.png`, fullPage). `scrollWidth` 1280 e 390 em Exportações, Sistema, Atendimento, Conversas, ficha, Leituras, Opções, Novo cliente (`/admin/novo`) e Vendas (`/admin/c/1/vendas`, a 390 também com uma venda). Loja 999 e conversa 999 dão 404. Com a análise em “Desligado”, Atendimento e Conversas mostram os avisos do modo.
- Navegar sem recarregar: menu, atalhos Ontem/7/30 dias, "Ver", datas invertidas (aviso e 30 dias), voltar e avançar, "Filtrar", filtro vazio, "Limpar filtros", paginação de Conversas (109 conversas) e de mensagens (450): nenhum evento `load`, endereço e item marcado atualizados. API abortada: skeleton com o menu e 3 tentativas em 11 s; outro destino com leitura pendente mostrou só o último; "Salvar" mostrou “Não deu para salvar...”, manteve o digitado e fez 1 POST; com a gravação pendente o botão fica desabilitado; sem o cookie, o menu leva a `/login`.
- Exportações e Sistema: com um clique de anúncio novo para Pedro, "Gerar arquivo" gerou e zerou a contagem; o botão de uma aba antiga disse “Não há nada pronto para exportar.” sem criar arquivo; download com o mesmo nome; "Marcar importado". Análise salva, recusada (início depois do fim; sair de “Conteúdo” sem ciência) mantendo o digitado, e “Desligado” com ciência avisando que o conteúdo foi apagado. Google Ads salvo esvaziou os secretos, que não voltaram em resposta nem página; "Voltar ao padrão do servidor". "Sincronizar agora" (api do Google falsa, ok e falha) e "Fazer backup agora" atualizaram a tabela sem perder o digitado. "Desconectar" (sessão falsa aberta com `admin.sessions.connect`) sem confirmação.
- Conversas e ficha: sorteio de 2; ficha suja pergunta “Sair sem salvar a ficha?” no link, menu e voltar, e o navegador avisa ao recarregar; "Salvar ficha"; "← Conversas", voltar e recarregar mantêm a amostra com a coluna Ficha atualizada; novo sorteio troca; paginar mensagens mantém o digitado sem aviso; salvar não recria o player; áudio responde 206 e `no-store`; cancelar "Limpar" e "Ignorar" não apaga; confirmados, mostram as mensagens da spec; voltar à ignorada mostra "Conversa não encontrada".
- Opções da ficha: adicionar, renomear, nome repetido recusado, ocultar em uso (confirmação, cancelada e aceita) e mostrar de novo, mantendo o rascunho de outro campo, sem `load`.
- Diferenças das capturas: Sistema e Conversas sem campos sobrepostos ou fora da borda (AD-004; as capturas móveis tinham 398 e 460 px de largura); ficha a 390 com margem à direita; ficha a 1280 com a coluna lateral em cerca de 304 px (na captura, cerca de 373 px e página de 1284), critérios em linhas de 3 e 2 e página 21 px mais alta. O resto é dado: horários, nomes dos CSV, `data-client`, `BASE_URL` do harness (`loja.exemplo`) e, em Atendimento, a divisão dentro/fora do horário e a data "desde", que dependem da hora em que o seed roda.
