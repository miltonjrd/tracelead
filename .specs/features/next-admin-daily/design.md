# Dia a dia do /admin no Next Design

**Spec**: `.specs/features/next-admin-daily/spec.md`
**Status**: Approved

---

## Architecture Overview

Mesmo desenho do painel (AD-003, usuário: "Página de navegador com API JSON"). O Server Component faz a primeira leitura; um único componente de navegador (`/admin/[[...tela]]`) troca de tela, lê e grava por `/admin/api/`. Assim o skeleton, a repetição silenciosa e o abandono da leitura anterior existem num lugar só. Navegar pelo roteador do Next com `loading.tsx` não dá a repetição silenciosa e foi descartado.

O que depende da memória do worker (sessões do WhatsApp e arquivo de conversas) passa pela API interna.

```mermaid
sequenceDiagram
    participant B as Navegador
    participant N as Next
    participant S as src/services
    participant W as Worker
    B->>N: GET /admin/c/1/vendas
    N->>S: leitura da tela
    N->>B: HTML pronto
    B->>N: GET /admin/api/... (ou falha: repete em 5 s)
    B->>N: POST /admin/api/lojas/1/desativar
    N->>S: setClientActive
    N->>W: pausar (falha: 502 e a lista gravada)
    N->>B: lista relida
```

## Code Reuse Analysis

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `weeklyReport`, `lastSpendDate`, `listSales`, `updateSale`, `deleteSale`, `setOrigem`, `overdueByStore`, `countLeads`, `createClient`, `createUser`, `setClientActive` | `src/services/` | Nenhuma regra repetida no Next |
| `json`, `guardWrite` | `web/lib/api.ts` | Rotas novas; entra `adminFromRequest` |
| `toLogin`, `RETRY_MS`, `NETWORK_ERROR` | `web/app/painel/use-contacts.ts` | Sessão, repetição e falha de gravação |
| `askWorker` | `web/lib/worker.ts` | Mesmo token e tempo limite para os comandos novos |
| `app.css` | `public/app.css` | Mesmas classes; nenhum CSS novo |

## Components

- **`src/services/adminView.ts`**: dados prontos de cada tela (lojas, relatório, contatos, vendas, esperas, contagem do menu), com textos, datas e valores formatados.
- **`src/services/adminActions.ts`**: validação e gravação de nova loja e de venda, com as mensagens de hoje.
- **`src/internalApi.ts`**: `POST /internal/lojas/:id/pausar`, `/retomar`, `/ignorar` `{ contatoId }`.
- **`web/app/admin/api/`**: `GET lojas`, `GET lojas/:id/{relatorio,contatos,vendas}`, `GET sem-resposta`; `POST lojas`, `lojas/:id/{ativar,desativar}`, `lojas/:id/contatos/:cid/{origem,ignorar}`, `lojas/:id/vendas/:vid`, `.../excluir`. Recusa de regra: 422 `{ erro }`.
- **`web/app/admin/`**: layout com o menu, `app.tsx` (endereço, leitura, skeleton, `popstate`) e uma view por tela. Destinos não migrados são `<a>` comuns.

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Leitura falha | Repete a cada 5 s | Skeleton |
| Gravação falha por rede ou 500 | Tela mantida | Texto de rede |
| Regra recusa | 422 | Mensagem de hoje, digitado mantido |
| 401 | `toLogin` | Login |
| Worker fora ao ativar/desativar | 502 depois de gravar | Texto de rede e estado gravado |
| Worker fora ao ignorar | 502, nada apagado | Texto de rede |

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| O 404 das telas do Fastify usa a lista com os botões Desativar/Reativar | `src/routes/adminKit.ts` (`loadClient`) | Apagar os POSTs quebraria esses botões | `clientListPage` e os POSTs `ativar`/`desativar` ficam no Fastify até a etapa seguinte |
| As telas restantes do Fastify consultam `/admin/sem-resposta/estado` | `src/routes/admin.ts` | Mover a rota quebra a contagem do menu | A rota fica; o Caddy casa só `/admin/sem-resposta` exato |
| Arquivo de conversas é aberto só pelo worker | `src/server.ts` | Next apagaria sem o conteúdo | "Ignorar contato" vai pela API interna |
| Testes usam telas do `/admin` no Fastify | `test/flow.test.ts`, `test/adminCreateClient.test.ts`, `test/alertAdmin.test.ts`, `test/web/session.test.ts` | Quebram na troca | Cada troca move as afirmações para serviços ou Next, sem apagar afirmação |
| Menu em duas implementações | `src/views/admin.ts` | Divergência | Prova compara os dois menus (T6) |

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Navegação | `history.pushState` num componente só | Controle da leitura e da repetição |
| Textos formatados | Prontos no serviço | Fuso e moeda não se repetem no navegador |
