# Resultados, Funil e WhatsApp no Next Design

**Spec**: `.specs/features/next-panel-store/spec.md`
**Status**: Approved

---

## Architecture Overview

Mesmo desenho da etapa 1 (AD-003, usuário: "Página de navegador com API JSON"): o Server Component faz a primeira leitura e a põe no HTML; um componente de navegador troca e grava por rotas JSON em `/painel/api/`; regras e textos ficam em `src/services`. Não há abordagem nova a escolher. O WhatsApp mantém as Server Actions que já tem e só ganha o corpo.

```mermaid
sequenceDiagram
    participant B as Navegador
    participant N as Next
    participant S as src/services
    B->>N: GET /painel/resultados (sem parâmetros)
    N->>B: 307 para o período guardado no cookie, se houver
    N->>S: loadResults
    S->>N: ResultsDto
    N->>B: HTML com a tela pronta
    B->>N: GET /painel/api/resultados?atalho=30
    N->>B: ResultsDto (ou falha: repete em 5 s)
    B->>N: POST /painel/api/funil/:id/subir
    N->>S: guardWrite, moveStage
    N->>B: etapas relidas e mensagem
```

---

## Code Reuse Analysis

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `resolveResultsPeriod`, `resultsReport`, `attendanceReport`, `countOverdueWaits` | `src/services/` | Chamadas por `loadResults`, a mesma sequência de `GET /painel/resultados` |
| `formatSpan`, `BUCKET_LABEL` | `src/views/conversations.ts` | Textos do atendimento; ficam, o `/admin` usa |
| Geometria do gráfico | `src/views/results.ts` | Muda para o serviço antes de a view sair |
| `listStagesWithCounts`, `createStage`, `renameStage`, `moveStage`, `deleteStage`, `createTemplateStages` | `src/services/funnel.ts` | Nenhuma regra repetida no Next |
| `json`, `storeFromRequest`, `sessionFromRequest`, `guardWrite` | `web/lib/api.ts` | Todas as rotas novas |
| `toLogin`, `NETWORK_ERROR` | `web/app/painel/use-contacts.ts` | Sessão vencida e falha de rede |
| `rememberedList` | `web/proxy.ts` | Mesmo redirecionamento para o período |
| `screenModel`, `healthLine` | `web/lib/view.ts` | O corpo do WhatsApp só ganha marcação |
| `app.css` | `public/app.css` | Mesmas classes de hoje; nenhum CSS novo |

---

## Components

### Dados de Resultados
- **Location**: `src/services/resultsDto.ts`
- **Interfaces**: `loadResults(db, client, query, now): Promise<ResultsDto>` - período, datas, aviso, cartões já formatados, geometria do gráfico, tabela do gráfico, quebras e atendimento (`null` com a análise desligada)

### Rotas
- `GET /painel/api/resultados?atalho|de&ate` → `ResultsDto`
- `GET /painel/api/funil` → `{ etapas }`
- `POST /painel/api/funil` `{ nome }`, `/painel/api/funil/modelo`, `/painel/api/funil/:id/{renomear,subir,descer,excluir}` → `{ etapas, mensagem? }`; `PanelError` responde 422 `{ erro, etapas }`

### Tela Resultados
- **Location**: `web/app/painel/resultados/`
- Atalhos são links e "Ver" é um formulário GET, interceptados no navegador. `history.pushState` só depois de a leitura chegar; `popstate` relê o endereço. Uma leitura nova cancela a pendente (`AbortController`) e o temporizador de 5 s.

### Período lembrado
- **Location**: `web/lib/period.ts`
- `encodePeriod(period): string` (vazio quando há aviso) e `decodePeriod(cookie): Record<string,string>`; cookie `tl-periodo-<loja>`, `Path=/painel`

### Tela Funil
- **Location**: `web/app/painel/funil/`
- Cada campo de nome é estado do navegador, chaveado pelo id: reler a lista não apaga o que está digitado. Confirmação com `window.confirm`.

### Segunda venda
- `markSold` lança `PanelError` quando o contato já está `vendeu`; a rota responde 422 com `jaVendido: true`; a tela fecha a janela e mostra o erro no aviso.

### Aviso de contatos novos
- `useContacts` ganha a leitura da página 1: `history.replaceState` com `listHref(filtros, 1)` depois de a resposta chegar.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Leitura de período falha | Repete a cada 5 s | Nada muda até chegar |
| Ação do funil falha (rede, 500) | Mantém a lista | Texto de rede |
| `PanelError` no funil | 422 com a mensagem e a lista | Mensagem junto do formulário ou da etapa |
| 401 | `toLogin` | Tela de login |
| Falha inesperada numa gravação | 500; log só com loja e id | Texto de rede |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| `createStage` confere nome e limite em leituras separadas da inserção | `src/services/funnel.ts` (`createStage`) | Duas abas criam etapa repetida | Conferir e inserir numa transação `IMMEDIATE` (T1) |
| `pushState` nativo junto do roteador do Next | `web/app/painel/resultados/` | Voltar pode mostrar período errado | Prova de voltar e avançar no navegador (T7) |
| Testes de sessão, menu e alertas usam `/painel/funil` e `/painel/resultados` como telas do Fastify | `test/alertPanel.test.ts`, `test/flow.test.ts` e outros | Quebram na troca | Cada troca move as afirmações para os serviços, o Next ou `/painel/sem-resposta`, sem apagar afirmação |
| Depois da troca nenhuma tela da loja é do Fastify | `public/alerts.js` | A parte de loja do script fica sem uso; o `/admin` ainda usa o arquivo | Fica como está; limpeza fora da etapa |
| `healthNote` é usado pelo `/admin` | `src/views/admin.ts:11` | Apagar `views/whatsapp.ts` quebra o admin | T15 mantém `healthNote` |
| Antes da troca o proxy do teste manda a rota ao Fastify | `test/web/harness.ts` | Tela nova sem estilo nos testes | Testes pedem direto ao Next até a tarefa de troca; as imagens são tiradas depois |

---

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Gráfico | SVG em React a partir da geometria do serviço | A regra fica testável e a CSP continua sem estilo em linha |
| Textos formatados | Prontos no DTO | Fuso e moeda não se repetem no navegador |
| WhatsApp | Server Actions mantidas | Já testadas; só falta o visual |
