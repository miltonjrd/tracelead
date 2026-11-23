# Análise de atendimento Design

**Spec**: `.specs/features/conversation-analysis/spec.md`
**Status**: Approved

---

## Architecture Overview

Todo registro nasce do mesmo ponto que hoje cria contatos (AD-001): `processUpsert` em `src/services/baileysInbound.ts`. Um novo módulo `conversations` recebe cada mensagem individual (cliente ou loja), decide se vale registrar, grava os horários no banco principal e, na loja em "Conteúdo", grava texto e áudio fora dele.

```mermaid
flowchart TD
    WA[Baileys: messages.upsert / messages.update] --> PU[processUpsert]
    PU -->|mensagem do cliente| HI[handleInboundMessage - contato, como hoje]
    PU --> REC[recordMessage]
    REC -->|modo, bloqueio, chat antigo| GATE{registrar?}
    GATE -->|não| DROP[descarta]
    GATE -->|sim| META[(tracker.db: conversations, conversation_messages)]
    GATE -->|modo Conteúdo| CS[contentStore]
    CS --> TXT[(conversations.db: texto criptografado)]
    CS --> AUD[/data/audio: arquivos criptografados/]
    META --> MET[attendance: métricas]
    META --> ADM[/admin: Conversas, Leituras/]
    TXT --> ADM
    AUD --> ADM
    JOB[job diário: retenção 60 dias] --> CS
    JOB --> META
    BK[backup diário] -.só copia.-> META
```

Divisão dos dados:

| Dado | Onde | No backup |
| ---- | ---- | --------- |
| Horário, remetente, tipo, estado do conteúdo, ficha, bloqueios, modo e horário comercial | `tracker.db` | sim |
| Texto das mensagens (criptografado) | `conversations.db`, arquivo SQLite separado | não |
| Áudios (criptografados) | pasta `audio/`, um arquivo por áudio | não |

**Abordagens consideradas** (todas entregam o mesmo escopo):

1. **Escolhida: gancho em `processUpsert` + dois bancos.** Segue o AD-001 (um processo, sem worker), e o texto fica fora do backup como o usuário pediu para o áudio e confirmou para o texto.
2. Tudo em `tracker.db`, texto criptografado. Mais simples, mas o backup (14 dias, mais rclone) guardaria o texto já limpo. Descartada pela resposta 1 do usuário.
3. Fila e worker separados para baixar áudio. Isola falhas, mas traz de volta a infraestrutura que o AD-001 evitou, para 1 a 5 lojas. Descartada; o download roda no processo, com tempo máximo.

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `processUpsert`, `senderPhone`, `isOldChat`, `maxAgeMs` | `src/services/baileysInbound.ts` | Mesmo funil de filtros (idade, grupo, telefone, chat antigo) para as duas direções |
| `createHistoryProbe` | `src/services/historyProbe.ts` | Decidir se o chat da loja para um número novo é antigo |
| `WhatsAppSessions` | `src/services/whatsappSessions.ts` | Ligar `messages.update` (edição e apagar) e dar `updateMediaMessage` ao download |
| `runJob`, `recentRuns`, `Cron` | `src/jobs/runs.ts`, `src/jobs/scheduler.ts` | Job de retenção, listado na tela de sistema |
| `openDb` e migrações Drizzle | `src/db/client.ts`, `drizzle/` | Migração 0010; `openDb` serve de modelo para o banco de conteúdo |
| `localDate`, `localDateTime`, `fromLocal`, `addDays` | `src/lib/time.ts` | Períodos, horário comercial e fuso da loja |
| `html`, `page`, `render`, `adminNav`, `loadClient`, `requireRole('admin')` | `src/lib/html.ts`, `src/views/*`, `src/routes/admin.ts` | Telas novas no `/admin`, só admin |
| `weekly` filtro De/até e atalhos | `src/routes/panel.ts`, `src/views/panel.ts` | Mesmo comportamento do filtro de datas |
| `purgeStaleContacts` | `src/services/purgeStale.ts` | Não mexe nas conversas (edge case): chaves por telefone, sem FK para `contacts` |
| `setup`, `login`, `FakeSock` | `test/helpers.ts`, `test/fakeWhatsApp.ts` | Testes de integração das rotas e do registro |

### Integration Points

| System | Integration Method |
| ------ | ------------------ |
| `contacts` | Só leitura: junção por `(clientId, phone)` para origem, campanha, status, etapa e venda. Mensagem da loja nunca escreve em `contacts` |
| `sales`, `funnelStages` | Só leitura, para o contexto da conversa e os cruzamentos |
| Backup | `runBackup` não muda: continua copiando só `tracker.db`; um teste garante que `conversations.db` e `audio/` ficam de fora |
| Baileys | `downloadMediaMessage(m, 'buffer', {}, { reuploadRequest })`, `messages.upsert`, `messages.update` |

---

## Components

### Chave e criptografia

- **Purpose**: Cifrar e decifrar texto e bytes com AES-256-GCM.
- **Location**: `src/lib/crypto.ts`
- **Interfaces**:
  - `parseKey(hex: string): Buffer | null` - 64 hex, senão `null`
  - `encryptBytes(key: Buffer, data: Buffer): Buffer` - `versão(1) | iv(12) | tag(16) | cifrado`
  - `decryptBytes(key: Buffer, blob: Buffer): Buffer | null` - `null` se a chave ou o blob não servem
  - `encryptText` / `decryptText` - UTF-8 sobre as de cima
- **Dependencies**: `node:crypto`
- **Reuses**: nada

### Armazém de conteúdo

- **Purpose**: Guardar e apagar texto e áudio fora do banco principal.
- **Location**: `src/services/conversations/contentStore.ts`
- **Interfaces**:
  - `openContentStore(opts: { dbPath: string; audioDir: string; key: Buffer }): ContentStore`
  - `putText(clientId, messageId, text)`, `getText(messageId): string | 'ilegivel' | null`
  - `putAudio(clientId, messageId, bytes)`, `getAudio(clientId, messageId): Buffer | 'ilegivel' | null`
  - `deleteMessages(messageIds: number[])`, `deleteClient(clientId)`, `sweepOrphans(existingIds: Set<number>)`
- **Dependencies**: `better-sqlite3`, `node:fs`, `src/lib/crypto.ts`
- **Reuses**: o padrão de `openDb` (pragmas, WAL). Uma tabela `message_contents(message_id PK, client_id, body BLOB, audio_file TEXT, updated_at)`, criada com `CREATE TABLE IF NOT EXISTS`
- Arquivo de áudio: `audio/<clientId>/<messageId>.enc`; escrita em arquivo temporário e `rename`.

### Classificador de mensagem

- **Purpose**: Dizer, para um `WAMessage`, o tipo, o texto/legenda e se é uma edição ou um apagar.
- **Location**: `src/services/conversations/classify.ts`
- **Interfaces**:
  - `classifyMessage(m: WAMessage): { kind: Kind; text: string | null; audioSeconds: number | null } | { skip: true }`
  - `Kind = 'texto' | 'audio' | 'imagem' | 'video' | 'documento' | 'figurinha' | 'outro'`
- **Dependencies**: `normalizeMessageContent` do Baileys
- **Reuses**: `messageText` e `isRealMessage` (movidos para este módulo ou reexportados)
- Reação, mensagem de protocolo e stub do sistema voltam `skip`.

### Registro das mensagens

- **Purpose**: Decidir e gravar uma mensagem, uma só vez.
- **Location**: `src/services/conversations/recorder.ts`
- **Interfaces**:
  - `recordMessage(deps, client, m, phone, ctx: { fromMe; hasRef; oldChat: () => Promise<boolean> }): Promise<{ status: 'ignorada' } | { status: 'registrada'; messageId: number; conversationId: number }>`
  - `applyEdit(deps, client, waId, newText)` e `applyRevoke(deps, client, waId)`
  - `deps = { db, store: ContentStore | null, downloadAudio?: (m) => Promise<Buffer>, log }`
- **Dependencies**: `contentStore`, `classify`, schema novo
- **Reuses**: `isOldChat` (passado em `ctx.oldChat`)
- Ordem: modo da loja, bloqueio do número, chat antigo (cliente sem ref; loja sem conversa nem contato), duplicata por `(clientId, waId)`, `conversations` upsert, `conversation_messages` insert, depois o conteúdo. Gravar o conteúdo antes do `insert` da mensagem não é possível (precisa do id): grava a linha com `conteudo = 'pendente'`, grava o conteúdo, e vira `guardado`; o varredor de órfãos e a retenção tratam o resto.

### Limpeza e bloqueio

- **Purpose**: "Limpar conversa", "Ignorar contato" e apagar o conteúdo de uma loja.
- **Location**: `src/services/conversations/lifecycle.ts`
- **Interfaces**:
  - `clearConversation(deps, clientId, phone)` e `ignoreContact(deps, clientId, phone)` - inserem o bloqueio primeiro e depois apagam
  - `wipeClientContent(deps, clientId)` - ao baixar da loja de "Conteúdo"
  - `isBlocked(db, clientId, phone): boolean`
- **Dependencies**: `contentStore`, schema
- **Reuses**: transações do `better-sqlite3` como em `purgeStale.ts`

### Retenção

- **Purpose**: Apagar conteúdo de conversas paradas há 60 dias.
- **Location**: `src/jobs/retention.ts`
- **Interfaces**: `runRetention(deps, now): Promise<string>` (texto de resumo para `job_runs`)
- **Dependencies**: `contentStore`, `lifecycle`
- **Reuses**: `runJob`; registrado em `src/jobs/scheduler.ts` às 04:00 (depois do backup das 03:00)

### Horário comercial

- **Purpose**: Validar, guardar e consultar o horário de atendimento.
- **Location**: `src/lib/businessHours.ts`
- **Interfaces**:
  - `defaultHours(): BusinessHours` - segunda a sábado, 08:00 a 18:00
  - `parseHours(input): BusinessHours | Error` - início antes do fim, formato `HH:MM`
  - `isWithinHours(ts, tz, hours): boolean`
- **Dependencies**: `src/lib/time.ts`

### Métricas de atendimento

- **Purpose**: Calcular faixas, mediana, parada, follow-up e cruzamentos.
- **Location**: `src/services/attendance.ts`
- **Interfaces**:
  - `attendanceReport(db, client, range: { from: number; to: number }, now): AttendanceReport`
- **Dependencies**: schema, `businessHours`, `contacts`/`sales`/`clicks` (leitura)
- **Reuses**: `localDate`/`fromLocal`; as regras (faixa, 24 h, follow-up) ficam aqui, testáveis, e não nas views

### Conversas e leitura

- **Purpose**: Lista com filtros, sorteio, linha do tempo e áudio.
- **Location**: `src/services/conversationList.ts` (lista, filtros, sorteio) e `src/services/conversationView.ts` (linha do tempo e contexto)
- **Interfaces**:
  - `listConversations(db, client, filters, now)`; `drawConversations(db, client, filters, n, rand)`
  - `conversationDetail(db, store, client, id, page)`; `conversationAudio(db, store, client, id, messageId)`
- **Reuses**: `attendance` (situação de cada conversa), consultas de `panel.ts`

### Ficha e relatório de leituras

- **Purpose**: Guardar a ficha, calcular a nota e agregar.
- **Location**: `src/services/readingNotes.ts` (ficha, opções, nota) e `src/services/readingReport.ts` (agregados)
- **Interfaces**:
  - `saveNote(db, client, conversationId, input)`; `scoreNote(ratings): { points; max }`
  - `listOptions(db, kind)`, `addOption`, `renameOption`, `hideOption`
  - `readingReport(db, client, range, now)`

### Rotas e telas

- **Purpose**: `/admin/c/:cid/atendimento`, `/conversas`, `/conversas/:id`, `/conversas/:id/audio/:msgId`, `/leituras`, `/leituras/opcoes`, ações `limpar`, `ignorar`, `ficha`, e o formulário de modo em `/sistema`.
- **Location**: `src/routes/conversations.ts` (rotas, registradas em `src/app.ts`), `src/views/conversations.ts` (telas); `adminNav` ganha "Atendimento", "Conversas" e "Leituras"
- **Reuses**: `requireRole('admin')`, `loadClient`, `render`, tokens do `DESIGN.md`
- A tela de sistema e a lista de contatos ganham os controles em `src/routes/admin.ts` e `src/views/admin.ts`.

---

## Data Models

```typescript
// clients (novas colunas)
conversationMode: 'off' | 'metrics' | 'content'   // padrão 'off'
conversationConsentBy: string | null
conversationConsentAt: number | null
businessHours: string | null                       // JSON; null = padrão

// conversations: uma por (clientId, phone)
interface Conversation {
  id: number; clientId: number; phone: string
  startedBy: 'cliente' | 'loja'
  startedAt: number          // primeira mensagem registrada
  firstClientAt: number | null
  lastMessageAt: number
  lastSender: 'cliente' | 'loja'
}                            // UNIQUE (clientId, phone)

// conversation_messages
interface ConversationMessage {
  id: number; conversationId: number; clientId: number
  waId: string             // UNIQUE (clientId, waId)
  sender: 'cliente' | 'loja'
  sentAt: number
  kind: Kind
  content: 'nenhum' | 'pendente' | 'guardado' | 'apagado' | 'indisponivel' | 'revogado'
  audioSeconds: number | null
}

// conversation_blocks: PK (clientId, phone)
interface Block { clientId: number; phone: string; kind: 'limpa' | 'ignorada'; createdAt: number }

// reading_options (listas globais) e fichas
interface ReadingOption { id: number; kind: 'motivo' | 'objecao' | 'criterio'; name: string; position: number; hidden: boolean }
interface ReadingNote {
  conversationId: number          // PK
  leadQuality: 'bom' | 'medio' | 'ruim' | null
  lossReasonId: number | null
  goodExample: boolean; needsTraining: boolean
  observation: string | null      // até 2000
  updatedAt: number
}
// reading_note_objections (conversationId, optionId) e
// reading_note_criteria (conversationId, optionId, rating: 'fez' | 'parcial' | 'nao_fez' | 'na')
```

**Relationships**: `conversations` liga a `contacts` só por `(clientId, phone)`, sem chave estrangeira, para sobreviver a `purge-old-contacts`. A migração 0010 semeia seis critérios, os motivos de perda e as objeções da proposta aprovada.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| `CONVERSATION_KEY` ausente ou inválida | `parseKey` devolve `null`; "Conteúdo" não liga e o armazém não abre | Aviso na tela de sistema da loja |
| Download do áudio falha ou passa de 20 s | `content = 'indisponivel'`, a mensagem segue | `[áudio indisponível]` na conversa; contagem na tela de sistema |
| Falha ao gravar o conteúdo (disco) | `content = 'indisponivel'`, log de erro sem conteúdo | Igual ao anterior |
| Decifrar falha (chave trocada) | `getText`/`getAudio` devolvem `'ilegivel'` | "Conteúdo ilegível" naquela mensagem |
| Mesma mensagem duas vezes | `UNIQUE (clientId, waId)` com `onConflictDoNothing` | Nada |
| Mensagem chega durante limpar/ignorar | O bloqueio é gravado antes de apagar, e `recordMessage` confere o bloqueio dentro da mesma transação do insert | Descartada |
| Queda entre gravar conteúdo e marcar `guardado` | Linha fica `pendente`; a retenção apaga o conteúdo órfão e marca `apagado` | Nenhum |
| Erro em um número no lote do `processUpsert` | `try/catch` por mensagem, como hoje | O resto segue |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| `processUpsert` descarta `fromMe` antes de tudo e o fluxo de contato depende disso | `src/services/baileysInbound.ts:138` | Uma mensagem da loja poderia criar contato ou mexer em `lastMessageAt` | O ramo da loja chama só `recordMessage`; teste prova que contatos, funil, vendas e exportação não mudam (MSG-01 AC10) |
| A sonda de chat antigo hoje só roda para mensagem do cliente | `src/services/baileysInbound.ts:157`, `src/services/historyProbe.ts` | Mensagem da loja para número com histórico poderia virar conversa | A sonda já usa a chave da mensagem e o horário; reaproveitada para a loja, com teste |
| Edição e apagar chegam por `messages.update`, não por `upsert` (`process-message.js:364`) | `src/services/whatsappSessions.ts:308` | Edição e apagar não chegam ao registro | Ligar `messages.update`; confirmar o formato do apagar (REVOKE) na T9 lendo o código do Baileys antes de implementar, com teste que usa o formato real |
| Duas bases sem transação em comum | `contentStore.ts` | Conteúdo órfão ou linha `pendente` | Estados `pendente`/`guardado`, varredura de órfãos na retenção, teste da queda |
| Baileys `7.0.0-rc14` é candidato a lançamento | `package.json` | O download de mídia pode mudar | O download fica atrás de `downloadAudio` injetável e de um único módulo |
| Texto e áudio ao alcance de quem copia o volume `data` | `docker-compose.yml` | O volume inteiro (inclusive `conversations.db` e `audio/`) pode entrar em snapshot da VPS | Conteúdo criptografado, chave só no `.env`; `README` avisa sobre snapshots do volume |
| Trocar a chave deixa o conteúdo ilegível | `contentStore.ts` | Perda de leitura | Aviso no `.env.example`; "Conteúdo ilegível" na tela; a retenção limpa |
| Logs podem vazar conteúdo | `src/services/baileysInbound.ts`, logger do Baileys | Texto em arquivo de log | Nenhum log novo recebe texto; teste cobre o log do registro (ARQ-01 AC10) |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Algoritmo | AES-256-GCM, IV aleatório por item, versão no primeiro byte | Autenticado, no `node:crypto`, sem dependência nova |
| Banco do conteúdo | `better-sqlite3` direto, sem Drizzle | Uma tabela só; fora das migrações do banco principal |
| Métricas em JS | Carrega mensagens do período e calcula em memória | 1 a 5 lojas; regras testáveis sem SQL complexo |
| Bloqueio por telefone | Tabela própria, sem FK para `contacts` | Sobrevive ao `purge-old-contacts` e a contatos apagados |
| Listas da ficha | Tabela `reading_options`, globais, `hidden` em vez de apagar | Fichas antigas continuam legíveis |
| Retenção | 60 dias fixos no código, contados da última mensagem da conversa | Decisão do usuário; sem variável de ambiente para não divergir |

> **Project-level decisions:** `AD-002` (guardar o conteúdo) já está em `.specs/STATE.md`. As demais decisões acima valem só para esta feature.
