# Alerta de lead sem resposta Design

**Spec**: `.specs/features/unanswered-lead-alert/spec.md`
**Status**: Approved

---

## Abordagem

| Abordagem | Como funciona | Troca |
| --------- | ------------- | ----- |
| **A. Calcular na leitura + consulta a cada 30 s (escolhida)** | As esperas saem de `conversation_messages` a cada consulta; o navegador pergunta ao servidor | Sem job e sem estado para sincronizar; a consulta se limita às conversas dos últimos 7 dias em que o lead falou por último |
| B. Job que grava alertas numa tabela | Um cron por minuto cria e fecha alertas | Duplica o que as mensagens já dizem e precisa corrigir o estado a cada resposta, marcação ou mudança de horário |
| C. Server-Sent Events | O servidor empurra as mudanças | Conexões abertas e ainda um relógio no servidor, porque o prazo vence sem nenhum evento; para até 5 lojas não compensa |

## Architecture Overview

```mermaid
sequenceDiagram
    participant B as public/alerts.js
    participant R as GET /painel/sem-resposta
    participant W as services/waits.ts
    participant DB as SQLite
    B->>R: a cada 30 s
    R->>W: overdueLeads(client, now)
    W->>DB: conversas, mensagens, contatos, bloqueios, dispensas
    W-->>R: esperas estouradas
    R-->>B: {connected, count, blockHtml, items}
    B->>B: troca bloco e contador; sob lock, avisa só as chaves ainda não avisadas
    B->>B: som (Web Audio) e showNotification (sw.js)
```

**Onde as regras rodam.** Entrada, saída, ordem, contagem e os textos (inclusive os da notificação) ficam no servidor. No navegador ficam só o que depende dele: não repetir o aviso, agrupar os novos, coordenar abas, som e permissão. `alerts.js` recebe as APIs do navegador por parâmetro e roda nos testes do Node com um navegador simulado.

---

## Code Reuse Analysis

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `hoursFromColumn`, `isWithinHours` | `src/lib/businessHours.ts` | O cálculo do vencimento entra no mesmo arquivo |
| `fromLocal`, `localDate`, `addDays` | `src/lib/time.ts` | Percorrer os dias no fuso da loja |
| `saveConversationSettings` e `conversationCard` | `src/services/conversations/settings.ts`, `src/views/admin.ts` | O prazo entra no formulário que já salva modo e horário |
| `requireRole`, `isHtmx` | `src/routes/auth.ts` | Acesso das rotas novas |
| `resultsReport`, `resolveResultsPeriod`, `attendanceBlock` | `src/services/results.ts`, `src/views/results.ts` | Atalhos e cartões novos |
| `assetUrl` | `src/routes/static.ts` | Servir `alerts.js` com hash |
| Sementes `addContact`, `addConversation`, `setConversationMode` | `test/resultsSeed.ts` | Montar cenários |

---

## Components

### Vencimento em minutos úteis

- **Location**: `src/lib/businessHours.ts`
- **Interfaces**: `deadlineAt(start: number, minutes: number, tz: string, hours: BusinessHours): number | null` — instante em que a soma dos minutos úteis desde `start` chega a `minutes`; `null` com os sete dias fechados.

### Esperas

- **Location**: `src/services/waits.ts`
- **Interfaces**:
  - `hasAlert(client): boolean` — ativa, Baileys e análise diferente de `off`.
  - `waitsOf(messages, dismissals): Wait[]` — `Wait = { startAt, lastClientAt, endedAt, dismissed }`. Uma mensagem da loja encerra a espera; uma dispensa encerra a espera nas mensagens até `upToAt`.
  - `overdueLeads(db, client, now): OverdueLead[]` — `{ contactId, name, phone, startAt, lastClientAt }`, da mais antiga para a mais nova.
  - `dismissWait(db, clientId, contactId, upToAt, now): boolean` — `false` quando o contato não é da loja; `upToAt` é limitado à última mensagem do lead.
  - `countOverdueWaits(db, client, { from, to }, now): number`

### Rotas e tela da loja

- **Location**: `src/routes/panel.ts`, `src/views/alerts.ts`
- `GET /painel/sem-resposta` → `{ connected, count, blockHtml, items: [{ key, title, body }], summaryTitle }`; `key` = `contactId:startAt`.
- `POST /painel/sem-resposta/:id/dispensar` (corpo `ate` em ms) → o bloco novo para o HTMX; redireciona para `/painel` sem JS; 404 fora da loja.
- A página de Contatos já sai com o bloco renderizado. `panelNav` marca o link com `data-alert-feed` só em loja com alerta.

### Navegador

- **Location**: `public/alerts.js` (novo), `public/sw.js`
- `createAlerts(env)` com `env = { document, fetch, storage, locks, Notification, serviceWorker, AudioContext, location, setInterval }`.
- Preferências e chaves avisadas em `localStorage` (`tl-alertas`, `tl-avisadas`; esta guarda as últimas 500 chaves, para que um contato reaberto não avise de novo a mesma espera).
- `navigator.locks.request('tl-alertas', …)` torna atômico o "ler, marcar e avisar" entre abas.
- Som sintetizado com Web Audio: sem arquivo e dentro da CSP. Com o contexto `suspended`, mostra o pedido de toque (presente em todas as páginas do painel).
- A notificação sai silenciosa quando o som do alerta tocou ou está desligado; com o som bloqueado, vale o som do Windows. Assim uma aba sem toque que vença o lock não engole o aviso.
- Notificação por `registration.showNotification`; o `notificationclick` do `sw.js` foca uma janela do `/painel` ou abre uma.
- Resposta redirecionada para `/login` leva a página para lá.

### Gestor

- **Location**: `src/routes/admin.ts`, `src/views/alerts.ts`, `src/views/admin.ts`
- `GET /admin/sem-resposta` (página) e `GET /admin/sem-resposta/estado` (`{ count, blockHtml }`).
- `adminNav` ganha o link "Sem resposta" com contador. O link fica sempre no menu; o número só aparece quando há espera. `alerts.js` atualiza sem som nem permissão (`data-alert-feed` com `data-alert-silent`).

---

## Data Models

```typescript
// clients
alertMinutes: integer('alert_minutes').notNull().default(30)

// nova tabela lead_wait_dismissals, PK (client_id, phone, up_to_at)
{ clientId: number /* FK clients, cascade */; phone: string; upToAt: number; createdAt: number }
```

```typescript
// nova tabela contact_past_marks, índice (client_id, contact_id)
{ contactId: number /* FK contacts, cascade */; clientId: number; markedAt: number; endedAt: number }
```

`contacts` guarda só a última `status_at`. Toda mudança de status passa por `keepMark` (`src/services/marks.ts`) para o critério 6 de Resultados continuar valendo depois de reabrir ou marcar de novo. Marcações sobrescritas antes desta versão não são recuperáveis. Achado da verificação.

Uma linha por dispensa: o histórico é necessário para "Esperas acima do prazo" excluir as dispensadas. "Ignorar contato" apaga as linhas do número.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Consulta falha | `alerts.js` ignora o ciclo | Bloco e contador ficam como estavam |
| Sessão expirada | Redireciona para `/login` | Tela de login |
| Permissão negada ou sem `Notification` | Som continua | Mensagem de notificações bloqueadas |
| Som bloqueado pelo navegador | `resume()` no próximo toque | "Toque na tela para liberar o som dos alertas." |
| `locks` ou `serviceWorker` ausentes | Avisa sem lock; usa `new Notification` | Navegador antigo pode repetir o aviso entre abas |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| O navegador limita timers de aba escondida a cerca de 1 por minuto, e a economia de memória pode congelar a aba | `public/alerts.js` (novo) | Aviso atrasado ou perdido com a aba descartada | Consulta ao voltar a ficar visível; o limite vai para o README |
| JS do navegador não tem teste no repo hoje | `public/app.js:1` | Regra de aviso sem prova | Arquivo próprio com dependências injetadas, testado em `node:vm`; a notificação real do Windows é conferida no walk |
| `countOverdueWaits` poderia ler todo o histórico | `src/services/waits.ts` (novo) | Resultados lento com o tempo | Só conversas com última mensagem a partir de 90 dias antes do período; cobre 480 minutos mesmo com 1 h útil por semana |
| `pageview` da lista usa 7 dias por `max(last_message_at, status_at)`; o alerta usa só a última mensagem do lead | `src/services/panel.ts:117` | Um contato reaberto pode estar na lista e fora do alerta | É o que a spec define (7 dias da última mensagem do lead) |

---

## Tech Decisions

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Formato da consulta | JSON com o HTML do bloco pronto | O navegador não monta tela nem texto |
| Contador do menu | Sai pronto do servidor em cada página e é atualizado pela consulta | O critério "em todas as páginas" fica numa camada testada; a consulta se limita às conversas dos últimos 7 dias |
| Dispensa por instante | `upToAt` = última mensagem que a tela mostrava | Mensagem nova durante o clique não é engolida |
