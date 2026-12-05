# O resto do /admin no Next Design

**Spec**: `.specs/features/next-admin-rest/spec.md`
**Status**: Approved

---

## Architecture Overview

Mesmo desenho da next-admin-daily: o Server Component faz a primeira leitura, `app.tsx` troca de tela e lê e grava por `/admin/api/`. Nada de padrão novo.

O que depende do worker (arquivo de conversas, sessões do WhatsApp, execuções de backup e gasto) passa pela API interna; o Next não abre o arquivo de conversas. O CSV e o áudio continuam como rotas do Fastify: já têm sessão de admin, 404, `Range` e `no-store`, e o Caddy não as casa. Abrir o arquivo de conversas também no Next foi descartado: poria a chave num segundo processo.

```mermaid
sequenceDiagram
    participant B as Navegador
    participant N as Next
    participant S as src/services
    participant W as Worker
    B->>N: GET /admin/api/lojas/1/conversas/7
    N->>W: GET /internal/lojas/1/conversas/7 (token)
    W->>S: conversationDetail (decifra)
    W->>N: DTO, no-store
    N->>B: DTO, no-store
    B->>W: GET /admin/c/1/conversas/7/audio/3 (Caddy direto)
```

## Code Reuse Analysis

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `exportStats`, `createExportFile`, `listExportFiles`, `markFileImported` | `src/services/exports.ts` | Exportações |
| `saveConversationSettings`, `recordingSummary`, `saveGoogleAdsSettings`, `clearGoogleAdsSettings`, `connectionHealth`, `recentRuns`, `runJob` | `src/services/`, `src/jobs/` | Sistema |
| `attendanceReport`, `readingReport`, `listConversations`, `drawConversations`, `conversationDetail`, `saveNote`, `addOption`, `renameOption`, `hideOption`, `ignoreContact`, `clearConversation` | `src/services/` | Análise |
| `resolvePeriod`, `noteFromBody` | `src/routes/conversations.ts` | Movem para serviço |
| `useActions`, `send`, `Flash`, `ScreenSkeleton`, `parseRoute` | `web/app/admin/` | Mesmo padrão |
| `app.css` | `public/app.css` | Mesmas classes; só o conserto de largura (AD-004) |

## Components

- **`src/services/adminSystemView.ts`**: dados prontos de Exportações e Sistema. Segredos saem como booleano.
- **`src/services/analysisView.ts`**: período, Atendimento, Leituras e Opções.
- **`src/services/conversationScreens.ts`**: lista, amostra por ids, ficha e leitura do formulário.
- **`src/internalApi.ts`**: conversa (leitura), limpar, ignorar por conversa, salvar análise, backup, gasto. Desconectar já existe. O estado da conexão passa a levar os motivos de saúde.
- **`web/lib/worker.ts`**: tempo limite de 3 s mantido para estado; backup e gasto usam 120 s.
- **`web/app/admin/`**: uma view por tela; `routes.ts` passa a casar todas.
- **Amostra**: o sorteio troca o endereço para `?amostra=<ids>`; voltar e recarregar relêem esses ids. "← Conversas" usa o último endereço da lista, guardado em `sessionStorage` por loja.
- **Aviso de ficha**: `app.tsx` pergunta antes de trocar de visita (link, menu, voltar) e registra `beforeunload`. A troca de página de mensagens é a mesma visita e não remonta a ficha.

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Leitura falha, inclusive worker fora na conversa | Repete a cada 5 s | Skeleton |
| Gravação falha por rede, worker ou 500 | Tela mantida | Texto de rede |
| Regra recusa | 422 | Mensagem de hoje, digitado mantido |
| Worker fora ao ler Sistema | Conexão como "Desconectado", resto da tela normal | Tela abre |
| Backup ou gasto falha | 200 com a tabela e a falha | “Falhou. Veja o detalhe na tabela.” |
| 401 | `toLogin` | Login |

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| `<main key={screen.seq}>` remonta a cada visita | `web/app/admin/app.tsx` | Paginar mensagens apagaria a ficha e o áudio | Paginação da conversa não muda `seq`; prova própria (T13) |
| Voltar do navegador não se cancela, só se desfaz | `web/app/admin/app.tsx` (`popstate`) | Aviso da ficha deixaria o endereço errado | Índice no `history.state` e `history.go` de volta; prova própria (T14) |
| Chamada ao worker com limite de 3 s | `web/lib/worker.ts:16` | Backup longo viraria erro | Limite próprio de 120 s |
| Texto decifrado passa a trafegar na API interna | `src/internalApi.ts` | Exposição em log ou cache | Só na rede do Compose, com token, `no-store`, sem log de corpo |
| Muitos testes afirmam sobre o HTML dessas telas | `test/conv*Screen.test.ts`, `test/flow.test.ts`, `test/exportBraid.test.ts`, `test/clientGoogleAds.test.ts`, `test/whatsappAdmin.test.ts`, `test/alertSettings.test.ts` | Quebram na troca | Cada troca move as afirmações para serviço ou Next, sem apagar |
| O 404 do Fastify usa a lista com Desativar/Reativar | `src/routes/adminKit.ts` | Sobra da etapa anterior | T15 remove; CSV e áudio respondem 404 em texto |

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| CSV e áudio | Ficam no Fastify | Já fazem o que os critérios pedem |
| Amostra do sorteio | Ids no endereço | Sobrevive a recarregar sem gravar no banco |
