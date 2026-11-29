# Teste inicial da migração para Next.js Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: sem `design.md`; a arquitetura está na spec e nas notas abaixo
**Status**: Done
**Approved**: 2026-11-28 - user: "aprovo, execute e use revisor"
**Build**: `npm run typecheck; npm run build; npm run web:build --if-present`
**Run unit**: `npx tsx --test --test-reporter=spec test/*.test.ts`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-reporter=spec test/web/*.test.ts`

`web:build` passa a existir na T4. Antes dela, o gate usa só `typecheck`, `build` e `npm test`.

---

## Notas de arquitetura

- O Next fica em `web/`, com as dependências no `package.json` da raiz, e importa de `src/`.
- A API interna é uma segunda instância do Fastify, em outra porta (`INTERNAL_PORT`, padrão 3001). O Caddy só aponta para a 3000.
- Contrato: `GET /internal/whatsapp/:clientId`, `POST .../conectar` e `POST .../desconectar` devolvem `{ status, lastEventAt }`; limite atingido responde 409.
- A sessão é resolvida no `proxy.ts`, porque Server Components não gravam cookies (documentação do Next).

## Riscos a resolver no teste

| Risco | Situação | Onde |
| ----- | -------- | ---- |
| O código atual importa `.ts` com caminho `.js` | Não confirmado na documentação consultada | T4; se não resolver sem alterar os imports de `src/`, parar e perguntar |
| `better-sqlite3` dentro do `proxy.ts` | O proxy usa o runtime Node e a biblioteca está na lista de pacotes externos do Next; o uso conjunto não foi confirmado | T5 |
| `openDb` localiza as migrações por `import.meta.url` | O empacotamento do Next pode mudar esse caminho | T2 |
| `style-src` | O exemplo do Next põe nonce também em `style-src`; a spec só o prevê em `script-src` | T6; se for preciso, perguntar antes de mudar a spec |
| Origem em Server Actions | O Next compara `Origin` com `x-forwarded-host` ou `host` | T8, atrás do Caddy na T9 |
| Um teste atual depende do horário | `test/convListScreen.test.ts` monta datas em UTC; falhou às 21h05 de São Paulo (448 passam, 1 falha) | T1 |

---

## Test Coverage Matrix

> Gerada a partir do código e da spec; confirmar antes de executar. Diretrizes encontradas: README (`npm test`); sem outras, aplicado o padrão forte.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Serviços, banco e API interna (`src/`) | integration | Cada critério e cada erro | `test/*.test.ts` | `npm test` |
| App Next (`web/`) | e2e | Cada critério contra o build de produção, com worker de WhatsApp falso | `test/web/*.test.ts` | Run web |
| Compose e Caddy | e2e | Cada rota dos critérios | `test/web/*.test.ts` | Run web (precisa de Docker) |
| Relatório | none | Revisão pelo usuário | - | Build |

## Gate Check Commands

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas em `src/` | `npm test` |
| Full | Tarefas em `web/` e no Compose | `npm test` e Run web |
| Build | Fim de fase | `npm run typecheck && npm run build && npm run web:build && npm test` |

---

## Execution Plan

### Phase 1: Base e maior risco

```
T1 → T2 → T3 → T4
```

### Phase 2: Login, segurança e WhatsApp

```
T4 → T5 → T6 → T7 → T8
```

### Phase 3: Proxy e resultado

```
T8 → T9 → T10
```

---

## Task Breakdown

### T1: Corrigir o teste de filtro por data para usar o fuso da loja

**What**: Corrigir o teste de filtro por data para usar o fuso da loja
**Where**: `test/convListScreen.test.ts`
**Depends on**: None
**Requirement**: NEXT-01

**Done when**:

- [x] Os checks de NEXT-01 cobertos por esta tarefa passam
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `test(conversations): build filter dates in the store timezone`


**Status**: Done
---

### T2: Permitir abrir o banco sem migrar

**What**: Permitir abrir o banco sem migrar
**Where**: `src/db/client.ts`
**Depends on**: T1
**Requirement**: NEXT-01

**Done when**:

- [x] Os checks de NEXT-01 cobertos por esta tarefa passam
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(db): open the database without migrating`


**Status**: Done
---

### T3: API interna do WhatsApp com token, ligada pelo servidor atual

**What**: API interna do WhatsApp com token, ligada pelo servidor atual
**Where**: `src/internalApi.ts`
**Depends on**: T2
**Requirement**: NEXT-03

**Done when**:

- [x] Os checks de NEXT-03 cobertos por esta tarefa passam
- [x] Gate `quick` passa

**Tests**: integration
**Gate**: quick
**Commit**: `feat(worker): add internal whatsapp api`


**Status**: Done
---

### T4: Esqueleto do Next importando banco e serviços de src, com build de produção

**What**: Esqueleto do Next importando banco e serviços de src, com build de produção
**Where**: `web/next.config.ts`
**Depends on**: T3
**Requirement**: NEXT-01

**Done when**:

- [x] Os checks de NEXT-01 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add next app using current services`


**Status**: Done
---

### T5: Sessão atual no proxy: redirecionamentos e renovação do cookie

**What**: Sessão atual no proxy: redirecionamentos e renovação do cookie
**Where**: `web/proxy.ts`
**Depends on**: T4
**Requirement**: NEXT-02

**Done when**:

- [x] Os checks de NEXT-02 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): reuse the current login session`


**Status**: Done
---

### T6: CSP com nonce e cabeçalhos de segurança

**What**: CSP com nonce e cabeçalhos de segurança
**Where**: `web/lib/security.ts`
**Depends on**: T5
**Requirement**: NEXT-05

**Done when**:

- [x] Os checks de NEXT-05 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): send csp with nonce`


**Status**: Done
---

### T7: Cliente da API interna com limite de 3 segundos

**What**: Cliente da API interna com limite de 3 segundos
**Where**: `web/lib/worker.ts`
**Depends on**: T6
**Requirement**: NEXT-03

**Done when**:

- [x] Os checks de NEXT-03 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add worker client`


**Status**: Done
---

### T8: Tela de WhatsApp com estado, QR, conectar e desconectar

**What**: Tela de WhatsApp com estado, QR, conectar e desconectar
**Where**: `web/app/painel/whatsapp/page.tsx`
**Depends on**: T7
**Requirement**: NEXT-03

**Done when**:

- [x] Os checks de NEXT-03 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(web): add whatsapp screen`


**Status**: Done
---

### T9: Compose local com Next, worker e Caddy dividindo as rotas

**What**: Compose local com Next, worker e Caddy dividindo as rotas
**Where**: `docker-compose.spike.yml`
**Depends on**: T8
**Requirement**: NEXT-04

**Done when**:

- [x] Os checks de NEXT-04 cobertos por esta tarefa passam
- [x] Gate `full` passa

**Tests**: e2e
**Gate**: full
**Commit**: `feat(spike): split routes between next and fastify`


**Status**: Done
---

### T10: Relatório do teste com a nova estimativa

**What**: Relatório do teste com a nova estimativa
**Where**: `.specs/features/nextjs-spike/result.md`
**Depends on**: T9
**Requirement**: NEXT-06

**Done when**:

- [x] Os checks de NEXT-06 cobertos por esta tarefa passam
- [x] Gate `build` passa

**Tests**: none
**Gate**: build
**Commit**: `docs(specs): record next spike result`


**Status**: Done
---

## Checks

**C1** - A tela mostra o aviso de conexão calculado por `connectionHealth` para a loja da sessão; `web/` não tem cópia dessas funções (NEXT-01, AC 1)
Proof: run web | ✔ C1:

**C2** - Abrir o banco pelo Next não aplica migração pendente (NEXT-01, AC 2)
Proof: run web | ✔ C2:

**C3** - 100 pedidos do Next que gravam, com o worker gravando junto, terminam sem erro de banco ocupado (NEXT-01, AC 3)
Proof: run web | ✔ C3:

**C4** - `npm test`, `npm run typecheck` e `npm run build` terminam sem falha (NEXT-01, AC 4)
Proof: `npm test && npm run typecheck && npm run build`

**C5** - O cookie obtido no `/login` do Fastify abre a tela do Next com 200 (NEXT-02, AC 1)
Proof: run web | ✔ C5:

**C6** - Sem cookie, com token desconhecido, expirado ou de loja inativa, o Next redireciona para `/login` sem dados da loja (NEXT-02, AC 2)
Proof: run web | ✔ C6:

**C7** - Admin é redirecionado para `/admin` (NEXT-02, AC 3)
Proof: run web | ✔ C7:

**C8** - Usuário com troca de senha pendente é redirecionado para `/senha` (NEXT-02, AC 4)
Proof: run web | ✔ C8:

**C9** - Pedido que renova a sessão devolve `sid` com `Path=/`, `HttpOnly`, `SameSite=Lax`, `Max-Age=604800` e `Secure` só com `BASE_URL` https (NEXT-02, AC 5)
Proof: run web | ✔ C9:

**C10** - Depois do logout no Fastify, o mesmo cookie é redirecionado para `/login` (NEXT-02, AC 6)
Proof: run web | ✔ C10:

**C11** - Ação com `Origin` de outro host é recusada e o worker não recebe chamada (NEXT-02, AC 7)
Proof: run web | ✔ C11:

**C12** - Cada um dos oito estados aparece com um texto distinto (NEXT-03, AC 1)
Proof: run web | ✔ C12:

**C13** - Em `aguardando_qr` a tela traz o QR do código atual do worker (NEXT-03, AC 2)
Proof: run web | ✔ C13:

**C14** - A tela consulta a cada 2 s só em `conectando`, `aguardando_qr` e `reconectando`, sem recarregar (NEXT-03, AC 3)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

**C15** - Os três botões de conexão pedem a conexão ao worker e mostram o estado sem recarregar (NEXT-03, AC 4)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

**C16** - "Desconectar" pede confirmação, chama o worker e mostra "Desconectado" sem recarregar (NEXT-03, AC 5)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

**C17** - Com o limite atingido aparece "Limite de conexões atingido" (NEXT-03, AC 6)
Proof: run web | ✔ C17:

**C18** - Loja `cloud` vê que não há nada para conectar, sem botão (NEXT-03, AC 7)
Proof: run web | ✔ C18:

**C19** - Worker com erro ou sem resposta em 3 s gera "Não foi possível consultar o WhatsApp. Tente de novo em instantes.", sem "Desconectado" (NEXT-03, AC 8)
Proof: run web | ✔ C19:

**C20** - Identificador de loja enviado pelo navegador é ignorado (NEXT-03, AC 9)
Proof: run web | ✔ C20:

**C21** - API interna sem o token correto responde 401 e não toca nas sessões (NEXT-03, AC 10)
Proof: run unit | ✔ C21:

**C22** - Sem `INTERNAL_API_TOKEN` a API interna não abre porta (NEXT-03, AC 11)
Proof: run unit | ✔ C22:

**C23** - Os logs do worker e do Next não contêm o QR nem o token (NEXT-03, AC 12)
Proof: run web | ✔ C23:

**C24** - `/painel/whatsapp` e `/_next/*` chegam ao Next pelo Caddy (NEXT-04, AC 1)
Proof: run web | ✔ C24:

**C25** - Os demais caminhos, como `/painel`, `/login`, `/t.js`, `/health` e `/webhook`, chegam ao Fastify (NEXT-04, AC 2)
Proof: run web | ✔ C25:

**C26** - Pelo Caddy e pelas portas publicadas, nada da API interna responde (NEXT-04, AC 3)
Proof: run web | ✔ C26:

**C27** - Recriar o serviço do Next mantém o mesmo contêiner do worker, sem reinício (NEXT-04, AC 4)
Proof: run web | ✔ C27:

**C28** - A CSP traz as diretivas atuais, nonce no `script-src` e nenhum `unsafe-inline` ou `unsafe-eval` (NEXT-05, AC 1)
Proof: run web | ✔ C28:

**C29** - Duas respostas da mesma página têm nonces diferentes (NEXT-05, AC 2)
Proof: run web | ✔ C29:

**C30** - Abrir, conectar, ver o QR e desconectar no navegador gera zero violações de CSP (NEXT-05, AC 3)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

**C31** - O HTML vem com `nosniff`, `Referrer-Policy: same-origin` e `Cache-Control: no-store` (NEXT-05, AC 4)
Proof: run web | ✔ C31:

**C32** - `result.md` dá o veredito e a evidência de cada uma das cinco dúvidas (NEXT-06, AC 1)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

**C33** - `result.md` lista ajustes, problemas e a nova estimativa com sua base (NEXT-06, AC 2)
Proof: walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff

---

## Handoff

**Settled mid-build:** none
**Dispatched:** none
**Walked:** 2026-11-28, Chromium sem janela (Playwright instalado fora do projeto).
1. Compose com Caddy e Baileys real: login em `https://localhost:18443/login` (loja criada pela CLI), `/painel/whatsapp`, "Conectar WhatsApp"; o QR real apareceu sem recarregar, zero violação de CSP na tela. Nenhum número pareado.
2. Next + API interna + WhatsApp falso (`seed` e `startNext` de `test/web/harness.ts`, cookie do login do Fastify):
   - C14: consultas em 6,5 s: conectando 3, aguardando_qr 4, reconectando 3; desconectado, qr_expirado, conectado e substituida 0. O QR trocou sozinho, sem recarregar.
   - C15: "Conectar WhatsApp", "Gerar novo QR" e "Reconectar WhatsApp" mostraram "Conectando…" sem recarregar.
   - C16: a confirmação "Desconectar o WhatsApp? Novos contatos deixam de chegar."; cancelar não mandou pedido; aceitar desconectou no worker e mostrou "O WhatsApp ainda não está conectado.", sem recarregar.
   - C30: abrir, conectar, ver o QR e desconectar: zero violação de CSP e zero erro no console.
3. C32 e C33: `result.md` traz veredito e evidência das cinco dúvidas, ajustes, problemas e a estimativa com sua base.
