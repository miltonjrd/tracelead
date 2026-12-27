# Login e senha no Next.js Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow.

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: inline, abaixo
**Status**: In Progress
**Approved**: 2026-12-26 - user: "roda ai"
**Build**: `npm run typecheck; npm run web:build`
**Run unit**: `npx tsx --test --test-reporter=spec test/loginApi.test.ts test/alertPanel.test.ts test/alertLeads.test.ts test/alertAdmin.test.ts test/webAlerts.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/login.test.ts test/web/alerts.test.ts`

## Design

- Caddy manda ao Next só `GET` e `HEAD` de `/login` e `/senha`; os `POST` seguem no Fastify, com o mesmo limite, a mesma checagem de origem e o mesmo cookie.
- O `POST` responde `{ destino }` ou `{ erro }`. O 429 é reconhecido pelo status.
- `web/proxy.ts` redireciona quem não pode ver a tela, renova ou apaga o cookie e põe os cabeçalhos.
- O botão fica desabilitado até a página hidratar, para o navegador nunca enviar o formulário sozinho.
- `/painel/sem-resposta` e `/admin/sem-resposta/estado` deixam de mandar `blockHtml`, que o Next não lê.

## Test Coverage Matrix

> Guidelines found: `CLAUDE.md` (só os testes afetados em cada tarefa; suíte inteira no fim).

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Rotas Fastify | integration | Sucesso e cada recusa | `test/*.test.ts` | `npx tsx --test test/<arquivo>.test.ts` |
| Telas Next | e2e | Cada critério da tela | `test/web/*.test.ts` | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts` |
| Dependências e CSS | none | build | - | build |

## Gate Check Commands

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Rotas do Fastify | `npm run typecheck` e os arquivos de `test/` afetados |
| Full | Telas e rotas do Next | Quick, mais `npm run web:build` e os arquivos de `test/web/` afetados |
| Build | Dependências, e o fim da feature | `npm run typecheck && npm run web:build && npm test && npm run test:web` |

---

## Execution Plan

### Phase 1: Telas

```
T1 → T2 → T3
```

### Phase 2: Limpeza

```
T3 → T4 → T5 → T6
```

---

## Task Breakdown

### T1: Os POSTs de `/login` e `/senha` respondem JSON a quem pede JSON (`destino` ou `erro`); o formulário de hoje continua igual

**What**: Os POSTs de `/login` e `/senha` respondem JSON a quem pede JSON (`destino` ou `erro`); o formulário de hoje continua igual
**Where**: `src/routes/auth.ts`
**Depends on**: None
**Requirement**: NLG-01

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `quick`

**Tests**: integration
**Gate**: quick
**Commit**: `feat(auth): answer login and password posts in JSON`

### T2: Tela `/login` no Next, roteada (GET e HEAD) pelos dois Caddyfiles e pelo proxy de teste; sai o GET do Fastify

**What**: Tela `/login` no Next, roteada (GET e HEAD) pelos dois Caddyfiles e pelo proxy de teste; sai o GET do Fastify
**Where**: `web/app/login/page.tsx`
**Depends on**: T1
**Requirement**: NLG-01

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `full`

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the login screen to Next`

### T3: Tela `/senha` no Next, roteada como a de login; sai o GET do Fastify

**What**: Tela `/senha` no Next, roteada como a de login; sai o GET do Fastify
**Where**: `web/app/senha/page.tsx`
**Depends on**: T2
**Requirement**: NLG-01

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `full`

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): move the password screen to Next`

### T4: Remove `layout.ts`, `public/app.js`, `public/alerts.js` e o HTML dos POSTs; a página de erro vira a mínima

**What**: Remove `layout.ts`, `public/app.js`, `public/alerts.js` e o HTML dos POSTs; a página de erro vira a mínima
**Where**: `src/app.ts`
**Depends on**: T3
**Requirement**: NLG-02

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `full`

**Tests**: integration
**Gate**: full
**Commit**: `refactor: drop the Fastify layout and its scripts`

### T5: Alertas respondem só dados: sai o HTML de `views/alerts.ts`; os testes passam a conferir os dados e a tela do Next

**What**: Alertas respondem só dados: sai o HTML de `views/alerts.ts`; os testes passam a conferir os dados e a tela do Next
**Where**: `src/routes/panel.ts`
**Depends on**: T4
**Requirement**: NLG-02

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `full`

**Tests**: integration
**Gate**: full
**Commit**: `refactor(alerts): answer data only`

### T6: Remove a dependência `htmx.org` e as regras `.htmx-request` do CSS

**What**: Remove a dependência `htmx.org` e as regras `.htmx-request` do CSS
**Where**: `package.json`
**Depends on**: T5
**Requirement**: NLG-02

**Status**: Done

**Done when**:

- [ ] O que está em What funciona e os testes afetados passam no gate `build`

**Tests**: none
**Gate**: build
**Commit**: `chore: remove htmx`

---

## Checks

**C1** - `/login` sem sessão é a tela de `captures/login-desktop.png` (NLG-01, AC 1)
Proof: browser captures/login-desktop.running.png

**C2** - `/login` sem sessão é a tela de `captures/login-mobile.png` (NLG-01, AC 1)
Proof: browser captures/login-mobile.running.png

**C3** - `/login` com sessão redireciona para `/admin` ou `/painel` (NLG-01, AC 2)
Proof: run web | ✔ NLG AC2: quem tem sessão não vê o login

**C4** - Entrar cria a sessão e abre `/senha`, `/admin` ou `/painel` (NLG-01, AC 3)
Proof: run web | ✔ NLG AC3: entrar abre o destino de cada usuário

**C5** - Login recusado é a tela de `captures/login-erro-desktop.png` (NLG-01, AC 4)
Proof: browser captures/login-erro-desktop.running.png

**C6** - Login recusado é a tela de `captures/login-erro-mobile.png` (NLG-01, AC 4)
Proof: browser captures/login-erro-mobile.running.png

**C7** - Login recusado mantém usuário e senha digitados (NLG-01, AC 4)
Proof: run web | ✔ NLG AC4: login recusado mantém o digitado

**C8** - `/senha` sem sessão redireciona para `/login` (NLG-01, AC 5)
Proof: run web | ✔ NLG AC5: senha sem sessão vai ao login

**C9** - `/senha` é a tela de `captures/senha-desktop.png` (NLG-01, AC 6)
Proof: browser captures/senha-desktop.running.png

**C10** - `/senha` é a tela de `captures/senha-mobile.png` (NLG-01, AC 6)
Proof: browser captures/senha-mobile.running.png

**C11** - Primeiro acesso é a tela de `captures/senha-primeiro-acesso-desktop.png`, sem Cancelar (NLG-01, AC 7)
Proof: browser captures/senha-primeiro-acesso-desktop.running.png

**C12** - Primeiro acesso é a tela de `captures/senha-primeiro-acesso-mobile.png`, sem Cancelar (NLG-01, AC 7)
Proof: browser captures/senha-primeiro-acesso-mobile.running.png

**C13** - Cancelar abre a área do papel (NLG-01, AC 8)
Proof: run web | ✔ NLG AC8: cancelar volta para a área do usuário

**C14** - Salvar senha troca a senha, derruba as outras sessões e abre a área (NLG-01, AC 9)
Proof: run web | ✔ NLG AC9: salvar a senha abre a área e derruba as outras sessões

**C15** - Troca recusada mostra a mensagem de hoje e mantém o digitado (NLG-01, AC 10)
Proof: run web | ✔ NLG AC10: troca recusada mostra a mensagem e mantém o digitado

**C16** - Troca recusada é a tela de `captures/senha-erro-desktop.png` (NLG-01, AC 10)
Proof: browser captures/senha-erro-desktop.running.png

**C17** - Troca recusada é a tela de `captures/senha-erro-mobile.png` (NLG-01, AC 10)
Proof: browser captures/senha-erro-mobile.running.png

**C18** - O 11º envio no minuto mostra a mensagem de muitas tentativas nas duas telas (NLG-01, AC 11)
Proof: run web | ✔ NLG AC11: o décimo primeiro envio avisa nas duas telas

**C19** - Falha de rede ou 500 mostra a mensagem e não repete (NLG-01, AC 12)
Proof: run web | ✔ NLG AC12: falha de envio avisa e não repete

**C20** - Envio pendente não deixa enviar de novo (NLG-01, AC 13)
Proof: run web | ✔ NLG AC13: um envio por vez

**C21** - Envio de senha de outra origem responde 403 sem trocar (NLG-01, AC 14)
Proof: run unit | ✔ NLG AC14: senha de outra origem responde 403

**C22** - As duas telas têm os cabeçalhos do Next e nenhuma violação de CSP (NLG-01, AC 15)
Proof: run web | ✔ NLG AC15: cabeçalhos e CSP das duas telas

**C23** - As duas telas registram o `sw.js` e declaram o manifesto (NLG-01, AC 16)
Proof: run web | ✔ NLG AC16: service worker e manifesto

**C24** - Os dois Caddyfiles levam a tela ao Next, diferenciando maiúsculas e método (NLG-01, AC 17)
Proof: run web | ✔ NLG AC17: Caddyfiles levam as telas ao Next e os POSTs ao Fastify

**C25** - Os arquivos e a dependência removidos não existem (NLG-02, AC 1)
Proof: run unit | ✔ NLG AC1: o HTML e o HTMX antigos não existem mais

**C26** - Ler e dispensar alertas responde os mesmos dados (NLG-02, AC 2)
Proof: run unit | ✔ NLG AC2: os alertas respondem os dados de hoje

**C27** - Falha em `/painel` ou `/admin` responde a página mínima com o mesmo status (NLG-02, AC 3)
Proof: run unit | ✔ NLG AC3: a página de erro é mínima

**C28** - Os comportamentos de alerta seguem provados no código do Next (NLG-02, AC 4)
Proof: run web | ✔ NLG AC4: os alertas continuam na tela do Next

---

## Handoff

**Settled mid-build:** none
**Dispatched:** none
**Walked:** none
