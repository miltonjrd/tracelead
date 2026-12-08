# Conexão do WhatsApp por código Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/whatsapp-pairing-code/design.md`
**Status**: In Progress
**Approved**: 2026-12-08 - user: "Executa"
**Build**: `npm run typecheck`
**Run unit**: `npx tsx --test --test-reporter=spec test/pairPhone.test.ts test/convPairing.test.ts test/internalApi.test.ts test/adminSystemView.test.ts test/pairingScreen.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-reporter=spec --test-concurrency=1 --test-timeout=600000 test/web/pairing.test.ts`

---

## Test Coverage Matrix

> Gerada a partir do código e da spec. Guidelines found: `CLAUDE.md` (só os testes afetados por tarefa; suíte inteira no fim da feature) - README só traz `npm test`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Domínio (`src/lib`, `src/services`) | unit | Um teste por critério e caso de borda | `test/*.test.ts` | `npx tsx --test test/<arquivo>.test.ts` |
| API interna (`src/internalApi.ts`) | integration | `app.inject`: sucesso, entrada inválida e acesso | `test/internalApi.test.ts` | `npx tsx --test test/internalApi.test.ts` |
| Modelo e componentes do painel (`web/lib`, `status-body.tsx`) | unit | Render estático e modelo, um teste por critério | `test/pairingScreen.test.ts` | `npx tsx --test test/pairingScreen.test.ts` |
| Telas do painel no navegador | e2e | Largura de 390 px, gestos e o que a tela mostra | `test/web/pairing.test.ts` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/pairing.test.ts` |
| Documentação | none | - | - | typecheck |

## Gate Check Commands

> Por `CLAUDE.md`, o gate de cada tarefa roda só os testes que ela afeta e substitui os níveis quick, full e build.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | Toda tarefa | `npx tsx --test test/<arquivos da tarefa>.test.ts` e, se mudou TypeScript, `npm run typecheck` |
| Web | Tarefa de `test/web/` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/pairing.test.ts` |
| Final | Fim da feature | `npm test` e `npm run test:web` |

---

## Execution Plan

### Phase 1: Worker

```
T1 → T2 → T3 → T4 → T5
```

### Phase 2: Gestor e cliente da API

```
T5 → T6 → T7
```

### Phase 3: Painel da loja

```
T7 → T8 → T9 → T10 → T11 → T12 → T13
```

### Phase 4: Documentação

```
T13 → T14
```

---

## Task Breakdown

### T1: Validar e normalizar o número

**What**: `pairingPhone(input)` devolve `55` + DDD + número, ou `null` se o número não é válido.
**Where**: `src/lib/brPhone.ts` (novo)
**Depends on**: None
**Reuses**: `src/lib/format.ts` (formato de telefone)
**Requirement**: PAIR-02

**Done when**:

- [x] Aceita 10 ou 11 dígitos com espaços, parênteses, hífens, `+` e `55` à frente
- [x] Devolve `null` para menos de 10, mais de 11 dígitos, letras e vazio
- [x] `npx tsx --test test/pairPhone.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T2: Pedir o código quando a sessão abre com número

**What**: `connect(clientId, { pairPhone })` guarda o número na sessão; no primeiro `qr`, pede o código ao socket e passa a `aguardando_codigo { code }`, sem expor o QR.
**Where**: `src/services/whatsappSessions.ts` (modify)
**Depends on**: T1
**Reuses**: `listen`, `ACTIVE`, `connect`, `FakeSock` de `test/fakeWhatsApp.ts` (ganha `requestPairingCode`)
**Requirement**: PAIR-01, PAIR-02

**Done when**:

- [x] `SessionStatus` ganha `aguardando_codigo { code }` e `codigo_expirado`; `desconectado` ganha `motivo?: 'codigo'`
- [x] `WaSocket.requestPairingCode` é opcional; o socket real já o traz
- [x] Segundo `connect` com a sessão ativa não pede outro código
- [x] `npx tsx --test test/convPairing.test.ts test/convSessions.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T3: Falha, expiração e limpeza do login incompleto

**What**: Falha do pedido volta a `desconectado` com `motivo: 'codigo'`; 2 minutos sem conexão passam a `codigo_expirado`; expiração, falha e `disconnect` apagam as credenciais.
**Where**: `src/services/whatsappSessions.ts` (modify)
**Depends on**: T2
**Reuses**: `expireQr`, `QR_TIMEOUT_MS`, `clearAuthState`
**Requirement**: PAIR-02, PAIR-03

**Done when**:

- [x] Recusa do WhatsApp e socket fechado antes do código dão `desconectado` com `motivo: 'codigo'` e credenciais apagadas
- [x] Aos 2 minutos em `aguardando_codigo`, o socket fecha, o estado é `codigo_expirado` e as credenciais somem
- [x] `disconnect` em `aguardando_codigo` encerra a sessão e apaga as credenciais
- [x] Pedir o QR depois de `codigo_expirado` abre o QR sem login incompleto
- [x] `npx tsx --test test/convPairing.test.ts test/convSessions.test.ts` passa

**Tests**: unit
**Gate**: quick

---

### T4: Não reabrir login incompleto e registrar a conexão

**What**: `resume()` ignora e apaga um login com `pairingCode` e sem `account`; a conexão aceita vira `conectado` com o número; log sem número nem código.
**Where**: `src/services/whatsappSessions.ts` (modify)
**Depends on**: T3
**Reuses**: `resume`, `loadAuthState`
**Requirement**: PAIR-01, PAIR-03, PAIR-05

**Done when**:

- [x] Reinício com credenciais de código sem `account` deixa a loja em `desconectado` e apaga as credenciais
- [x] Reinício com credenciais de uma conexão concluída reabre a sessão como antes
- [x] Com o código aceito, o estado é `conectado` e o número é o devolvido pelo WhatsApp
- [x] Nenhum log da sessão contém o número digitado nem o código
- [x] `npx tsx --test test/convPairing.test.ts test/convSessions.test.ts` passa

**Tests**: unit
**Gate**: quick

---

### T5: Receber o número na API interna

**What**: `POST /internal/whatsapp/:clientId/conectar` aceita `{ telefone }`, valida com `pairingPhone`, responde 400 se inválido e chama `connect` com o número normalizado.
**Where**: `src/internalApi.ts` (modify)
**Depends on**: T4
**Reuses**: `route`, `pairingPhone`
**Requirement**: PAIR-02, PAIR-05

**Done when**:

- [x] Sem `telefone`, `/conectar` abre o QR como hoje
- [x] `telefone` inválido dá 400 e não abre sessão
- [x] O número só entra pelo corpo; a resposta de uma loja nunca traz o código de outra
- [x] `npx tsx --test test/internalApi.test.ts` passa; `npm run typecheck` limpo

**Tests**: integration
**Gate**: quick

---

### T6: Rótulos dos estados novos no /admin

**What**: `aguardando_codigo` e `codigo_expirado` ganham rótulo e tom em Sistema.
**Where**: `src/services/adminSystemView.ts` (modify)
**Depends on**: T5
**Reuses**: tabela de rótulos existente
**Requirement**: PAIR-04

**Done when**:

- [x] "Aguardando o código ser digitado" com tom `warn` e "Código expirado" com tom `error`
- [x] "Desconectar" aparece em `aguardando_codigo`
- [x] O código nunca entra na visão do `/admin`
- [x] `npx tsx --test test/adminSystemView.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T7: Enviar o número ao worker

**What**: `askWorker` aceita `telefone` e o manda só no corpo do POST.
**Where**: `web/lib/worker.ts` (modify)
**Depends on**: T6
**Reuses**: `askWorker`
**Requirement**: PAIR-05

**Done when**:

- [x] O corpo JSON leva `telefone`; endereço, `query string` e cabeçalhos não
- [x] Sem `telefone`, o POST sai como hoje
- [x] `npx tsx --test test/pairingScreen.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T8: Modelo da tela com os estados novos

**What**: `screenModel` consulta de novo em `aguardando_codigo`, leva o código e `motivo`, e rotula o botão de `codigo_expirado`.
**Where**: `web/lib/view.ts` (modify)
**Depends on**: T7
**Reuses**: `IN_PROGRESS`, `CONNECT_LABEL`
**Requirement**: PAIR-01, PAIR-03

**Done when**:

- [x] `aguardando_codigo` entra em `IN_PROGRESS` e o modelo traz `code`
- [x] `codigo_expirado` tem `connectLabel` "Receber novo código"
- [x] O QR continua fora do modelo
- [x] `npx tsx --test test/pairingScreen.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T9: Ação de conectar com o número do formulário

**What**: `connect` lê o número do `FormData`, valida com `pairingPhone`, mostra o erro sem chamar o worker, e chama o worker com o número.
**Where**: `web/app/painel/whatsapp/actions.ts` (modify; o teste vai em `test/web/pairing.test.ts`)
**Depends on**: T8
**Reuses**: `command`, `askWorker`
**Requirement**: PAIR-02

**Done when**:

- [x] Número inválido devolve "Digite o número com DDD, por exemplo (11) 91234-5678." sem chamada ao worker
- [x] Número válido, com ou sem formatação, chega ao worker como `55` + DDD + número
- [x] "Conectar com QR code" chama o worker sem número
- [x] Os testes C11, C12 e C14 em `test/web/pairing.test.ts` (novo, criado aqui) passam com o gate web
- [x] `npm run typecheck` limpo

**Tests**: e2e
**Gate**: web

---

### T10: Formulário e código na tela

**What**: `StatusBody` mostra campo, "Receber código" e "Conectar com QR code" nos estados sem sessão, e o código com instruções em `aguardando_codigo`.
**Where**: `web/app/painel/whatsapp/status-body.tsx` (modify)
**Depends on**: T9
**Reuses**: `StateText`, `Failure`, classes `btn`, `flash`
**Requirement**: PAIR-01, PAIR-02, PAIR-03

**Done when**:

- [x] Nos estados sem sessão: campo "Número do WhatsApp (com DDD)", "Receber código" e "Conectar com QR code"
- [x] Em `aguardando_codigo`: código em grupos de 4, as instruções do critério e nenhum QR
- [x] `codigo_expirado` mostra "Código expirado." e "Receber novo código"; `desconectado` com `motivo: 'codigo'` mostra "Não foi possível gerar o código. Confira o número e tente de novo."
- [x] `npx tsx --test test/pairingScreen.test.ts test/convScreen.test.ts` passa; `npm run typecheck` limpo

**Tests**: unit
**Gate**: quick

---

### T11: Copiar o código e ligar a tela

**What**: Botão "Copiar código" que copia os 8 caracteres sem hífen e mostra "Copiado" por 3 segundos; `status.tsx` liga o formulário à ação.
**Where**: `web/app/painel/whatsapp/copy-code.tsx` (novo), `web/app/painel/whatsapp/status.tsx`
**Depends on**: T10
**Reuses**: `useActionState`, `useRestored`
**Requirement**: PAIR-01, PAIR-04

**Done when**:

- [x] "Copiar código" copia os 8 caracteres sem hífen e volta ao texto original após 3 segundos
- [x] O teste C7 em `test/web/pairing.test.ts` passa com o gate web
- [x] `npm run typecheck` limpo

**Tests**: e2e
**Gate**: web

---

### T12: Aviso de conexão em andamento no /painel

**What**: A tela inicial do painel trata `aguardando_codigo` como conexão em andamento, como já faz com `aguardando_qr`.
**Where**: `web/app/painel/page.tsx` (modify)
**Depends on**: T11
**Reuses**: `connecting` e o `switch` de estados da página
**Requirement**: PAIR-04

**Done when**:

- [x] Em `aguardando_codigo`, `/painel` mostra o aviso de conexão em andamento
- [x] O teste C24 em `test/web/pairing.test.ts` passa com o gate web
- [x] `npm run typecheck` limpo

**Tests**: e2e
**Gate**: web

---

### T13: Tela do código sem rolagem horizontal a 390 px

**What**: Teste de navegador a 390 px dos estados sem sessão e `aguardando_codigo`, sem rolagem horizontal.
**Where**: `test/web/pairing.test.ts` (modify)
**Depends on**: T12
**Reuses**: `test/web/harness.ts`, `test/fakeWhatsApp.ts`
**Requirement**: PAIR-01, PAIR-02, PAIR-03, PAIR-04

**Done when**:

- [x] O teste C26 passa: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/pairing.test.ts`
- [x] `npm run typecheck` limpo

**Tests**: e2e
**Gate**: web

---

### T14: Documentar a conexão por código

**What**: Passo a passo do código no README, ao lado do QR.
**Where**: `README.md` (modify)
**Depends on**: T13
**Reuses**: seção "WhatsApp" do README
**Requirement**: PAIR-01

**Done when**:

- [x] A seção "Baileys" descreve o código e diz que o número não é guardado
- [x] `npm run typecheck` limpo

**Tests**: none
**Gate**: quick

---

## Checks

**C1** - Número com espaços, parênteses, hífens, `+` e `55` vira `55` + DDD + número (PAIR-02, AC 2)
Proof: run unit | ✔ o número aceita formatação, + e 55 à frente e vira 55 + DDD + número

**C2** - Número com menos de 10 ou mais de 11 dígitos, letras ou vazio dá `null` (PAIR-02, AC 1)
Proof: run unit | ✔ número inválido não vira número de pareamento

**C3** - Nos estados sem sessão, a tela mostra o campo "Número do WhatsApp (com DDD)", "Receber código" e "Conectar com QR code" (PAIR-01, AC 1)
Proof: run unit | ✔ nos estados sem sessão a tela oferece o código e o QR

**C4** - Com número válido, a sessão pede o código desse número ao WhatsApp (PAIR-01, AC 2)
Proof: run unit | ✔ com número válido a sessão pede o código e passa a aguardando_codigo

**C5** - Em `aguardando_codigo` a tela mostra `ABCD-EFGH` e as instruções do critério (PAIR-01, AC 3)
Proof: run unit | ✔ em aguardando_codigo a tela mostra o código em grupos de 4 e as instruções

**C6** - Em `aguardando_codigo` o QR não aparece, nem no estado nem na tela (PAIR-01, AC 4)
Proof: run unit | ✔ em aguardando_codigo o QR não aparece

**C7** - "Copiar código" copia os 8 caracteres sem hífen e mostra "Copiado" por 3 segundos (PAIR-01, AC 5)
Proof: run web | ✔ copiar o código copia 8 caracteres sem hífen e mostra Copiado por 3 segundos

**C8** - Com o código aceito, o estado é `conectado` e mostra o número devolvido pelo WhatsApp (PAIR-01, AC 6)
Proof: run unit | ✔ com o código aceito a sessão fica conectada com o número do WhatsApp

**C9** - "Conectar com QR code" abre o QR como hoje (PAIR-01, AC 7)
Proof: run unit | ✔ conectar sem número abre o QR como antes

**C10** - Em `aguardando_codigo` a tela consulta de novo a cada 2 segundos (PAIR-01, AC 8)
Proof: run unit | ✔ aguardando_codigo faz a tela consultar de novo e leva o código

**C11** - Número inválido mostra "Digite o número com DDD, por exemplo (11) 91234-5678." e não chama o worker (PAIR-02, AC 1)
Proof: run web | ✔ número inválido mostra a orientação e não chama o worker

**C12** - O worker recebe `55` + DDD + número, também quando a loja digita formatado (PAIR-02, AC 2)
Proof: run web | ✔ o número digitado com formatação chega ao worker normalizado

**C13** - Recusa do WhatsApp ou socket fechado antes do código dá `desconectado` com a mensagem de falha (PAIR-02, AC 3)
Proof: run unit | ✔ recusa do WhatsApp volta a desconectado com motivo código e sem login salvo

**C14** - Worker sem resposta ao pedido mostra a mensagem de indisponibilidade (PAIR-02, AC 4)
Proof: run web | ✔ worker fora do ar mostra a mensagem de indisponibilidade

**C15** - Dois "Receber código" seguidos mantêm uma sessão e um código (PAIR-02, AC 5)
Proof: run unit | ✔ dois pedidos seguidos mantêm uma sessão e um código

**C16** - Sessão ativa ignora novo pedido de código e mantém o estado (PAIR-02, AC 6)
Proof: run unit | ✔ sessão ativa ignora novo pedido de código

**C17** - Aos 2 minutos em `aguardando_codigo` o estado é `codigo_expirado` e o socket fecha (PAIR-03, AC 1)
Proof: run unit | ✔ aos 2 minutos o código expira e o socket fecha

**C18** - Em `codigo_expirado` a tela mostra "Código expirado." e "Receber novo código" com o campo (PAIR-03, AC 2)
Proof: run unit | ✔ código expirado mostra a mensagem e Receber novo código

**C19** - Expiração e "Desconectar" em `aguardando_codigo` apagam as credenciais (PAIR-03, AC 3)
Proof: run unit | ✔ expirar ou desconectar durante o código apaga o login incompleto

**C20** - Reinício durante `aguardando_codigo` abre em `desconectado`, sem reabrir o login incompleto (PAIR-03, AC 4)
Proof: run unit | ✔ reinício com login incompleto abre desconectado e apaga as credenciais

**C21** - Logout pelo celular (401) mostra `desconectado_logout` com os dois caminhos (PAIR-03, AC 5)
Proof: run unit | ✔ logout pelo celular oferece o código e o QR

**C22** - Em Sistema, `aguardando_codigo` tem o rótulo "Aguardando o código ser digitado" com tom de aviso (PAIR-04, AC 1)
Proof: run unit | ✔ sistema rotula aguardando_codigo com tom de aviso

**C23** - Em Sistema, `codigo_expirado` tem o rótulo "Código expirado" com tom de erro (PAIR-04, AC 2)
Proof: run unit | ✔ sistema rotula codigo_expirado com tom de erro

**C24** - `/painel` mostra o aviso de conexão em andamento em `aguardando_codigo` (PAIR-04, AC 3)
Proof: run web | ✔ o painel avisa conexão em andamento enquanto aguarda o código

**C25** - "Desconectar" em `aguardando_codigo` encerra a sessão (PAIR-04, AC 4)
Proof: run unit | ✔ desconectar em aguardando_codigo encerra a sessão

**C26** - A 390 px a tela não rola na horizontal (PAIR-04, AC 5)
Proof: run web | ✔ a 390 px a tela do código não rola na horizontal

**C27** - Nenhum log nem o `/admin` contém o número digitado nem o código (PAIR-05, AC 1)
Proof: run unit | ✔ log e visão do admin não guardam número nem código

**C28** - A API interna entrega o código só à loja dona da sessão (PAIR-05, AC 2)
Proof: run unit | ✔ a API interna entrega o código só à loja dona

**C29** - O número vai só no corpo do POST, nunca em endereço, query nem cabeçalho (PAIR-05, AC 3)
Proof: run unit | ✔ o número vai só no corpo do POST ao worker

---

## Handoff

**Settled mid-build:** 2026-12-08, T10 - perguntei se podia editar os testes que fixam os rótulos antigos ("Conectar WhatsApp", "Gerar novo QR", "Reconectar WhatsApp") e o HTML exato da tela; user: "Sim, atualizar os testes (Recomendado)".
**Dispatched:** none
**Walked:** none

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3 → Phase 4

Phase 1:  T1 → T2 → T3 → T4 → T5
Phase 2:  T6 → T7
Phase 3:  T7 → T8 → T9 → T10 → T11 → T12 → T13
Phase 4:  T14
```

Execução sequencial, uma tarefa por vez, um commit por tarefa.
