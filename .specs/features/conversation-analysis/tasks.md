# Análise de atendimento Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, the walk, check_proofs, the Verifier and the screens sub-agent).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/conversation-analysis/design.md`
**Status**: Done
**Approved**: 2026-11-23 - user: "aprovo, começa pela T1"
**Build**: `npm run build; npm run typecheck`
**Run unit**: `npm test`

---

## Test Coverage Matrix

> Generated from codebase and spec - confirm before Execute. Guidelines found: none (sem `AGENTS.md`, `CONTRIBUTING.md` nem limite de cobertura) - strong defaults applied. Amostra: `test/flow.test.ts`, `test/baileysInbound.test.ts`, `test/offlineDrain.test.ts`, `test/exportBraid.test.ts`, `test/whatsappAuthState.test.ts`. Cada teste de critério leva no nome o ID e o número, por exemplo `MSG-01 AC01: ...`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| ---------- | ------------------ | -------------------- | ---------------- | ----------- |
| Regras e serviços (`src/services/conversations/*`, `attendance.ts`, `conversationList.ts`, `conversationView.ts`, `readingNotes.ts`, `readingReport.ts`, `src/lib/crypto.ts`, `src/lib/businessHours.ts`) | unit | Todos os ramos; 1:1 com os critérios do spec; todos os edge cases | `test/conv*.test.ts` | `npm test` |
| Jobs (`src/jobs/retention.ts`, `scheduler.ts`) | unit | Execução, falha e registro em `job_runs` | `test/conv*.test.ts` | `npm test` |
| Recebimento do WhatsApp (`baileysInbound.ts`, `whatsappSessions.ts`) | integration | Caminho feliz e cada regra de filtro, com `FakeSock` | `test/conv*.test.ts`, `test/baileysInbound.test.ts` | `npm test` |
| Rotas e telas (`routes/*.ts`, `views/*.ts`) | integration | Cada rota nova: caminho feliz, estado vazio, acesso negado a quem não é admin | `test/conv*.test.ts` | `npm test` |
| Schema / migração | unit | A migração preserva as linhas antigas e traz os padrões | `test/conv*.test.ts` | `npm test` |
| Documentos | none | - (gate de build) | - | build gate only |

## Gate Check Commands

> Generated from `package.json` - confirm before Execute.

| Gate Level | When to Use | Command |
| ---------- | ----------- | ------- |
| Quick | Tarefas só de serviço, schema ou lib | `npx tsx --test test/conv*.test.ts` |
| Full | Tarefas que tocam rota, view, recebimento ou sessão | `npm test` |
| Build | Fim de cada fase e tarefas de documento | `npm run build; npm run typecheck; npm test` |

---

## Execution Plan

Fases em sequência, tarefas em ordem dentro de cada fase.

### Phase 1: Base de dados, chave e regras puras

```
T1 → T2
T1 → T3
T2 → T4
T3 → T4
T3 → T5
```

### Phase 2: Registro das mensagens

```
T6 → T7
T7 → T8
T8 → T9
T7 → T10
T8 → T10
T9 → T11
T10 → T11
```

### Phase 3: Limpeza, retenção e backup

```
T12 → T13
T13 → T14
T15
```

### Phase 4: Métricas de atendimento

```
T16 → T17
T17 → T18
```

### Phase 5: Configuração e leitura no admin

```
T20 → T21
T20 → T22
T21 → T23
T22 → T23
T23 → T24
T19
```

### Phase 6: Ficha e relatório de leituras

```
T25 → T26
T25 → T27
T25 → T28
T28 → T29
```

### Phase 7: Documentos

```
T30
```

---

## Task Breakdown

### Phase 1: Base de dados, chave e regras puras

### T1: Chaves e caminhos na configuração

**What**: `loadConfig` lê `CONVERSATION_KEY`, `CONVERSATIONS_DB_PATH` e `AUDIO_DIR`, valida a chave e recusa caminhos dentro de `BACKUP_DIR`.
**Where**: `src/config.ts`
**Depends on**: None
**Reuses**: `loadConfig`, `positiveInt` em `src/config.ts`
**Requirement**: ARQ-01

**Done when**:

- [x] `conversation.key` é `null` quando `CONVERSATION_KEY` falta ou não tem 64 hex; é um `Buffer` de 32 bytes quando tem
- [x] `CONVERSATIONS_DB_PATH` padrão `./data/conversations.db` e `AUDIO_DIR` padrão `./data/audio`
- [x] `loadConfig` lança erro se `CONVERSATIONS_DB_PATH` ou `AUDIO_DIR` ficam dentro de `BACKUP_DIR`
- [x] `.env.example` documenta `CONVERSATION_KEY` e avisa que trocá-la deixa o conteúdo guardado ilegível
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(config): conversation key and content paths`

---

### T2: Criptografia AES-256-GCM

**What**: `encryptBytes`, `decryptBytes`, `encryptText`, `decryptText` com versão, IV aleatório e tag.
**Where**: `src/lib/crypto.ts`
**Depends on**: T1
**Reuses**: `node:crypto`
**Requirement**: ARQ-01

**Done when**:

- [x] Cifrar e decifrar devolve o original, texto e bytes
- [x] Dois cifrados do mesmo texto são diferentes (IV aleatório)
- [x] Chave errada ou blob adulterado devolve `null`, sem lançar
- [x] O blob cifrado não contém o texto em claro
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): AES-256-GCM helpers`

---

### T3: Tabelas e migração 0010

**What**: Migração com as colunas novas de `clients`, `conversations`, `conversation_messages`, `conversation_blocks`, `reading_options`, `reading_notes`, `reading_note_objections` e `reading_note_criteria`, mais a semente das listas aprovadas.
**Where**: `src/db/schema.ts`
**Depends on**: T1
**Reuses**: `drizzle/0009_*.sql` e `test/whatsappSchema.test.ts`
**Requirement**: CFG-01

**Done when**:

- [x] `npx drizzle-kit generate --name conversation_analysis` cria `drizzle/0010_conversation_analysis.sql` e o snapshot
- [x] Um banco na 0009 com clientes e contatos mantém tudo depois da 0010, e as lojas existentes ficam em `off` com `business_hours` nulo
- [x] `UNIQUE (client_id, phone)` em `conversations`, `UNIQUE (client_id, wa_id)` em `conversation_messages` e chave `(client_id, phone)` em `conversation_blocks`
- [x] A semente tem 6 critérios, 9 motivos de perda e 7 objeções com os nomes da proposta aprovada
- [x] `JobName` aceita `retention` (tipo) sem exigir mudança de SQL
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(db): conversation analysis tables`

---

### T4: Armazém de conteúdo

**What**: `openContentStore` guarda texto e áudio criptografados em `conversations.db` e `audio/`, e apaga por mensagem, por loja e por órfão.
**Where**: `src/services/conversations/contentStore.ts`
**Depends on**: T2, T3
**Reuses**: `openDb` (pragmas) e `src/lib/crypto.ts`
**Requirement**: ARQ-01

**Done when**:

- [x] `putText` e `getText` fazem ida e volta; o arquivo `conversations.db` não contém o texto em claro
- [x] `putAudio` grava `audio/<loja>/<mensagem>.enc` por arquivo temporário e `rename`; o arquivo não contém os bytes originais
- [x] `getText` e `getAudio` devolvem `"ilegivel"` com a chave trocada e `null` quando não existe
- [x] `deleteMessages`, `deleteClient` e `sweepOrphans` removem linhas e arquivos, e são seguros de repetir
- [x] Nada é gravado no banco principal
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): encrypted content store`

---

### T5: Horário comercial

**What**: `defaultHours`, `parseHours` e `isWithinHours`, com o fuso da loja.
**Where**: `src/lib/businessHours.ts`
**Depends on**: T3
**Reuses**: `localDateTime` de `src/lib/time.ts`
**Requirement**: CFG-01

**Done when**:

- [x] O padrão é segunda a sábado das 08:00 às 18:00, domingo fechado
- [x] `parseHours` recusa início igual ou depois do fim e formato fora de `HH:MM`
- [x] `isWithinHours` respeita o fuso da loja, o dia da semana e o dia fechado
- [x] Os limites: 08:00 está dentro e 18:00 está fora
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): business hours`

---

### Phase 2: Registro das mensagens

### T6: Classificador de mensagem

**What**: `classifyMessage` devolve tipo, texto ou legenda e duração do áudio, ou `skip` para reação, protocolo e stub.
**Where**: `src/services/conversations/classify.ts`
**Depends on**: T3
**Reuses**: `messageText` e `isRealMessage`
**Requirement**: MSG-01

**Done when**:

- [x] Texto simples, texto estendido e legenda de imagem devolvem o texto
- [x] Nota de voz e áudio comum devolvem `audio` e os segundos
- [x] Imagem, vídeo, documento e figurinha devolvem o tipo e nenhum arquivo
- [x] Reação, mensagem de protocolo e stub do sistema devolvem `skip`
- [x] Mensagem efêmera e visualização única são abertas antes de classificar
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): classify WhatsApp messages`

---

### T7: Registro de metadados

**What**: `recordMessage` aplica modo, bloqueio e duplicata e grava `conversations` e `conversation_messages` sem conteúdo.
**Where**: `src/services/conversations/recorder.ts`
**Depends on**: T3, T6
**Reuses**: `handleInboundMessage` como modelo de upsert
**Requirement**: MSG-01

**Done when**:

- [x] Loja em `metrics` ou `content` registra remetente, horário e tipo nos dois lados; loja em `off` não registra nada
- [x] Número bloqueado não registra
- [x] A mesma `waId` chegando duas vezes, e uma rajada de repetidas, gera uma só linha
- [x] `startedBy`, `firstClientAt`, `lastMessageAt` e `lastSender` seguem as mensagens
- [x] `recordMessage` não escreve em `contacts`
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `EDGE-01`, `MSG-01 AC01`, `MSG-01 AC02`, `MSG-01 AC08`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): record message metadata`

---

### T8: Registro de texto e áudio

**What**: `recordMessage` guarda o texto e baixa o áudio na loja em `content`, com tempo máximo e marcador de falha.
**Where**: `src/services/conversations/recorder.ts` (modificar)
**Depends on**: T4, T7
**Reuses**: `downloadAudio` injetado; `contentStore`
**Requirement**: ARQ-01

**Done when**:

- [x] Loja em `content` guarda o texto cifrado no armazém e marca a mensagem `guardado`
- [x] Áudio e nota de voz viram arquivo cifrado em `audio/`, fora do SQLite
- [x] Download que falha ou passa de 20 s marca `indisponivel` e a próxima mensagem segue
- [x] Imagem, vídeo, documento e figurinha guardam só o tipo e a legenda
- [x] Disco que não grava e chave ausente marcam `indisponivel` sem derrubar o lote
- [x] O texto e o áudio nunca vão para `console` nem para o `log`
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC03`, `ARQ-01 AC04`, `ARQ-01 AC05`, `ARQ-01 AC06`, `EDGE-02`, `EDGE-03`, `EDGE-04`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): store text and audio content`

---

### T9: Edição e apagar para todos

**What**: `applyEdit` troca o texto guardado; `applyRevoke` troca o texto pelo marcador e remove o áudio.
**Where**: `src/services/conversations/recorder.ts` (modificar)
**Depends on**: T8
**Reuses**: `contentStore`
**Requirement**: ARQ-01

**Done when**:

- [x] Antes de codar: confirmar no código do Baileys (`process-message.js`) o formato do evento de apagar (REVOKE) e usar esse formato nos testes
- [x] Edição troca o texto guardado pelo novo
- [x] Apagar para todos grava "[apagada pelo remetente]", remove o áudio e marca `revogado`
- [x] Edição ou apagar de mensagem desconhecida, de loja em `off` ou de número bloqueado não faz nada
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC12`, `ARQ-01 AC13`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): honor edits and deletes`

---

### T10: Ligar o registro ao recebimento

**What**: `processUpsert` chama `recordMessage` para mensagens do cliente e da loja, com as regras de chat antigo e ref, sem tocar em contatos para a loja.
**Where**: `src/services/baileysInbound.ts`
**Depends on**: T7, T8
**Reuses**: `isOldChat`, `senderPhone`, `maxAgeMs`, `handleInboundMessage`
**Requirement**: MSG-01

**Done when**:

- [x] Mensagem da loja é registrada e não cria contato nem muda `lastMessageAt`, funil, vendas ou exportação
- [x] Grupo, status, transmissão e newsletter ficam de fora, nos dois lados
- [x] Mensagem do cliente sem ref de conversa antiga não é registrada; com ref é registrada
- [x] Mensagem da loja para número com contato ou conversa é registrada; para número novo e sem histórico abre conversa sem contato; para chat antigo sem contato não é registrada
- [x] Mensagem antiga demais não é registrada, nos dois lados
- [x] Mensagem sem telefone resolvido não é registrada e o log traz `lid-sem-telefone`
- [x] Os testes existentes de `baileysInbound` seguem passando
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `MSG-01 AC03`, `MSG-01 AC04`, `MSG-01 AC05`, `MSG-01 AC06`, `MSG-01 AC07`, `MSG-01 AC09`, `MSG-01 AC10`, `MSG-01 AC11`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(whatsapp): record both sides of the chat`

---

### T11: Ligar edição, apagar e áudio à sessão

**What**: `WhatsAppSessions` assina `messages.update`, entrega o download de áudio com `updateMediaMessage` e abre o armazém.
**Where**: `src/services/whatsappSessions.ts`
**Depends on**: T9, T10
**Reuses**: `sock.ev.on` existentes e `FakeSock`
**Requirement**: ARQ-01

**Done when**:

- [x] `messages.update` com edição e com apagar chega a `applyEdit` e `applyRevoke` para a loja certa
- [x] O download de áudio usa `downloadMediaMessage` com `reuploadRequest` do socket
- [x] Sem `CONVERSATION_KEY` o armazém não abre e a loja em `content` registra só horários
- [x] `app.ts` e `server.ts` criam o armazém uma vez e o passam às sessões
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(whatsapp): edits, deletes and audio download`

---

### Phase 3: Limpeza, retenção e backup

### T12: Limpar, ignorar e apagar o conteúdo de uma loja

**What**: `clearConversation`, `ignoreContact`, `wipeClientContent` e `isBlocked`.
**Where**: `src/services/conversations/lifecycle.ts`
**Depends on**: T7, T8
**Reuses**: `purgeStale.ts` (transação) e `contentStore`
**Requirement**: ENC-01

**Done when**:

- [x] Limpar apaga texto e áudio, mantém horários e ficha, e bloqueia o número
- [x] Ignorar apaga texto, áudio, horários, remetentes e ficha, e bloqueia o número
- [x] O bloqueio é gravado antes de apagar e uma mensagem concorrente é descartada
- [x] Repetir a ação não dá erro, e o bloqueio sobrevive à retenção e à exclusão do contato
- [x] `wipeClientContent` apaga todo o conteúdo da loja e mantém horários e fichas
- [x] Contato, funil, vendas e exportação ficam como estão, e novas mensagens recebidas ainda atualizam o contato
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `EDGE-06`, `ENC-01 AC01`, `ENC-01 AC02`, `ENC-01 AC03`, `ENC-01 AC04`, `ENC-01 AC08`, `ENC-01 AC09`, `ENC-01 AC10`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): clear, ignore and wipe content`

---

### T13: Retenção de 60 dias

**What**: `runRetention` apaga texto e áudio das conversas paradas há 60 dias e varre órfãos.
**Where**: `src/jobs/retention.ts`
**Depends on**: T12
**Reuses**: `runJob` e `contentStore.sweepOrphans`
**Requirement**: ARQ-01

**Done when**:

- [x] Conversa com última mensagem há 60 dias ou mais perde texto e áudio, e continua com horários, tipos e ficha
- [x] Conversa com mensagem nova dentro de 60 dias mantém todo o conteúdo, inclusive o das mensagens antigas
- [x] Linhas `pendente` e conteúdo sem mensagem são limpos
- [x] O resumo traz o número de conversas e de áudios apagados
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC08`, `ARQ-01 AC09`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(jobs): conversation retention`

---

### T14: Agendar a retenção

**What**: O job `retention` roda todo dia às 04:00 e aparece como os outros jobs.
**Where**: `src/jobs/scheduler.ts`
**Depends on**: T13
**Reuses**: `startJobs`, `runJob`, `recentRuns`
**Requirement**: ARQ-01

**Done when**:

- [x] `runJob` aceita `retention` e grava em `job_runs`
- [x] `startJobs` agenda `0 4 * * *` no fuso dos jobs
- [x] Uma execução com falha registra `erro` e não derruba o agendador
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(jobs): schedule retention`

---

### T15: Backup sem o conteúdo

**What**: Teste que prova que o backup diário não leva `conversations.db` nem `audio/`.
**Where**: `test/conversationBackup.test.ts`
**Depends on**: T4
**Reuses**: `runBackup`
**Requirement**: ARQ-01

**Done when**:

- [x] Depois de um `runBackup`, `backups/` só tem cópias de `tracker.db`
- [x] A cópia do backup não contém a tabela `message_contents` nem o texto
- [x] Configurar o armazém dentro de `BACKUP_DIR` é recusado (T1)
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC07`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `test(conversations): backup leaves content out`

---

### Phase 4: Métricas de atendimento

### T16: Métricas de resposta

**What**: `attendanceReport` calcula faixas, sem resposta, mediana, horário comercial, parada e follow-up.
**Where**: `src/services/attendance.ts`
**Depends on**: T5, T7
**Reuses**: `localDate`, `fromLocal`
**Requirement**: MET-01

**Done when**:

- [x] As cinco faixas e a mediana batem com o exemplo do spec (2 min, 40 min, sem resposta, mediana 21 min)
- [x] Sem mensagem da loja em 24 h conta "sem resposta"
- [x] Conversas que começaram dentro e fora do horário comercial saem separadas
- [x] Parada há mais de 24 h sai por quem falou por último
- [x] Follow-up conta mensagem da loja 24 h ou mais depois da última do cliente, sem resposta no meio, e as conversas com ao menos um
- [x] Só entram conversas cuja primeira mensagem do cliente caiu no período
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `MET-01 AC03`, `MET-01 AC04`, `MET-01 AC05`, `MET-01 AC06`, `MET-01 AC07`, `MET-01 AC08`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(attendance): response metrics`

---

### T17: Cruzamentos das métricas

**What**: `attendanceReport` cruza as faixas com resultado, origem e campanha, trata conversas sem contato e informa desde quando há dados.
**Where**: `src/services/attendance.ts` (modificar)
**Depends on**: T16
**Reuses**: `contacts`, `sales`, `clicks` (leitura)
**Requirement**: MET-01

**Done when**:

- [x] Cada faixa mostra quantas conversas viraram vendeu, não comprou e aberto
- [x] As mesmas contagens saem por origem e por campanha
- [x] Conversas sem contato entram nas faixas e ficam fora dos cruzamentos
- [x] `since` é a data da primeira mensagem registrada da loja
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `MET-01 AC09`, `MET-01 AC10`, `MET-01 AC11`, `MET-01 AC12`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(attendance): outcome, origin and campaign crosses`

---

### T18: Tela Atendimento

**What**: Rota e tela `/admin/c/:cid/atendimento` com período, faixas, parada, follow-up e estado vazio, e item novo no menu.
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts`
**Depends on**: T17
**Reuses**: `adminNav`, `render`, filtro De/até do painel
**Requirement**: MET-01

**Done when**:

- [x] A tela abre com os últimos 30 dias e aceita De/até e os atalhos Ontem, 7 dias e 30 dias
- [x] Mostra faixas, mediana, parada, follow-ups, cruzamentos e a data inicial dos dados
- [x] Loja em `off` ou sem conversas mostra o estado vazio com o que fazer
- [x] Usuário de loja recebe acesso negado
- [x] O horário comercial alterado vale para as conversas já registradas
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `CFG-01 AC03`, `MET-01 AC01`, `MET-01 AC02`, `MET-01 AC13`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): attendance screen`

---

### Phase 5: Configuração e leitura no admin

### T19: Modo e horário na tela de sistema

**What**: Formulário de modo, aceite, horário comercial e resumo do registro em `/admin/c/:cid/sistema`.
**Where**: `src/routes/admin.ts` e `src/views/admin.ts`
**Depends on**: T5, T12
**Reuses**: `systemPage`, `loadClient`, `messages`
**Requirement**: CFG-01

**Done when**:

- [x] Loja nova mostra "Desligado"; trocar o modo vale só para as mensagens seguintes
- [x] "Conteúdo" exige a marcação de que a loja autorizou e grava quem marcou e quando
- [x] Sem `CONVERSATION_KEY`, "Conteúdo" não liga e o aviso aparece
- [x] Baixar de "Conteúdo" pede confirmação e apaga o conteúdo da loja, mantendo horários e fichas
- [x] Horário comercial editável dia a dia, padrão seg a sáb 8h às 18h; início depois do fim é recusado com erro
- [x] A tela mostra a data da última mensagem registrada e os áudios indisponíveis dos últimos 7 dias, e o job de retenção
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC01`, `ARQ-01 AC02`, `ARQ-01 AC11`, `CFG-01 AC01`, `CFG-01 AC02`, `CFG-01 AC04`, `CFG-01 AC05`, `CFG-01 AC06`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): conversation mode and business hours`

---

### T20: Lista de conversas: regras

**What**: `listConversations` e `drawConversations` com filtros, busca e sorteio.
**Where**: `src/services/conversationList.ts`
**Depends on**: T16
**Reuses**: `attendanceReport` (situação), consultas de `panel.ts`
**Requirement**: LER-01

**Done when**:

- [x] Filtros por período, origem, resultado, situação (sem resposta, resposta acima de 30 min, parada há mais de 24 h, com follow-up) e ficha
- [x] Busca por telefone ou nome
- [x] `drawConversations` devolve N conversas sem ficha do filtro atual, ao acaso, com o gerador injetado no teste
- [x] Ordem da mais recente para a mais antiga
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `LER-01 AC02`, `LER-01 AC03`, `LER-01 AC04`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): list, filters and draw`

---

### T21: Tela Conversas

**What**: Rota e tela `/admin/c/:cid/conversas` com a lista, os filtros, a busca e "Sortear conversas".
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts` (modificar)
**Depends on**: T18, T20
**Reuses**: `contactsPage` e o filtro de datas
**Requirement**: LER-01

**Done when**:

- [x] A lista traz telefone, nome, origem, status, nota da ficha, última mensagem e quem falou por último
- [x] Os filtros, a busca e o sorteio da tela usam o serviço, sem filtrar no navegador
- [x] Loja que não está em "Conteúdo" mostra só horários e remetentes e o aviso para ligar "Conteúdo"
- [x] Lista vazia mostra o estado vazio
- [x] Usuário de loja recebe acesso negado
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `LER-01 AC01`, `LER-01 AC10`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): conversations list screen`

---

### T22: Detalhe da conversa: regras

**What**: `conversationDetail` e `conversationAudio` montam a linha do tempo, o contexto e o áudio decifrado.
**Where**: `src/services/conversationView.ts`
**Depends on**: T4, T20
**Reuses**: `contacts`, `sales`, `funnelStages`
**Requirement**: LER-01

**Done when**:

- [x] Mensagens em ordem de horário com remetente, horário e texto, áudio ou marcador
- [x] Com contato, devolve origem, campanha, etapa, status e valor da venda
- [x] Conteúdo apagado devolve horários e remetentes com o aviso "Conteúdo apagado"
- [x] Páginas de 200 mensagens, das mais recentes
- [x] Texto ou áudio que não decifra volta como "Conteúdo ilegível" e as demais mensagens seguem
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `EDGE-05`, `LER-01 AC06`, `LER-01 AC07`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(conversations): conversation detail rules`

---

### T23: Tela da conversa e áudio

**What**: Rotas e tela `/admin/c/:cid/conversas/:id` e `/conversas/:id/audio/:msgId` com linha do tempo e player.
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts` (modificar)
**Depends on**: T21, T22
**Reuses**: `render`, `requireRole`
**Requirement**: LER-01

**Done when**:

- [x] A conversa abre com as mensagens, o contexto do contato e o player de cada áudio
- [x] O áudio sai decifrado com `Cache-Control: no-store`
- [x] Usuário que não é admin recebe acesso negado na conversa e no áudio
- [x] Texto e áudio não aparecem no `/painel`, nos CSVs, no relatório semanal nem no log de um registro completo
- [x] Loja fora de "Conteúdo" mostra horários e o aviso
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ARQ-01 AC10`, `LER-01 AC05`, `LER-01 AC08`, `LER-01 AC09`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): conversation screen with audio`

---

### T24: Limpar conversa e ignorar contato nas telas

**What**: Botões e rotas `limpar` e `ignorar` na tela da conversa, e "Ignorar contato" na lista de contatos.
**Where**: `src/routes/conversations.ts` e `src/views/admin.ts` (modificar)
**Depends on**: T12, T23
**Reuses**: `contactsPage`, `render`
**Requirement**: ENC-01

**Done when**:

- [x] "Limpar conversa" e "Ignorar contato" pedem confirmação dizendo que não podem ser desfeitos
- [x] A ação confirmada chama o serviço e volta para a tela com a mensagem de sucesso
- [x] "Ignorar contato" aparece na lista de contatos e na tela da conversa; "Limpar conversa" só na tela da conversa
- [x] Depois da ação, uma mensagem nova do número não aparece e o contato segue na lista
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `ENC-01 AC05`, `ENC-01 AC06`, `ENC-01 AC07`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): clear and ignore buttons`

---

### Phase 6: Ficha e relatório de leituras

### T25: Opções e ficha: regras

**What**: `listOptions`, `addOption`, `renameOption`, `hideOption`, `saveNote` e `scoreNote`.
**Where**: `src/services/readingNotes.ts`
**Depends on**: T3
**Reuses**: schema novo
**Requirement**: FIC-01

**Done when**:

- [x] `scoreNote` soma Fez = 2, Parcial = 1, Não fez = 0 e tira "Não se aplica" do total e do máximo
- [x] `saveNote` guarda qualidade do lead, motivo, objeções, seis critérios, marcadores e observação de até 2000 caracteres, e recusa mais que isso
- [x] Com venda na conversa o motivo de perda é ocultado e não é gravado
- [x] Ficha de conversa sem contato é aceita, e a ficha sobrevive ao conteúdo apagado
- [x] Adicionar e renomear opções; ocultar uma opção em uso a tira das novas fichas e mantém as antigas
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `FIC-01 AC03`, `FIC-01 AC04`, `FIC-01 AC05`, `FIC-01 AC06`, `FIC-01 AC08`, `FIC-01 AC09`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(readings): options and reading notes`

---

### T26: Tela de opções da ficha

**What**: Rota e tela `/admin/c/:cid/leituras/opcoes` para adicionar, renomear e ocultar motivos, objeções e critérios.
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts` (modificar)
**Depends on**: T25, T18
**Reuses**: `render`
**Requirement**: FIC-01

**Done when**:

- [x] A tela lista as três listas com adicionar, renomear e ocultar
- [x] Ocultar um item em uso mostra o aviso de que as fichas antigas o mantêm
- [x] Usuário de loja recebe acesso negado
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `FIC-01 AC07`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): reading options screen`

---

### T27: Ficha na tela da conversa

**What**: Formulário da ficha ao lado das mensagens, com nota calculada e salvar.
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts` (modificar)
**Depends on**: T23, T25
**Reuses**: `saveNote`
**Requirement**: FIC-01

**Done when**:

- [x] A ficha aparece ao lado das mensagens com todos os campos e a nota em pontos/máximo
- [x] Salvar grava a data e permite editar depois
- [x] Com venda, o motivo de perda some do formulário
- [x] Com o conteúdo apagado a ficha continua editável
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `FIC-01 AC01`, `FIC-01 AC02`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): reading note form`

---

### T28: Relatório das fichas: regras

**What**: `readingReport` agrega motivos, objeções, critérios, notas e cruzamentos.
**Where**: `src/services/readingReport.ts`
**Depends on**: T25, T16
**Reuses**: `attendanceReport` (faixas)
**Requirement**: REL-01

**Done when**:

- [x] Conta cada motivo e cada objeção
- [x] Mostra a parcela de Fez, Parcial e Não fez por critério e aponta o com mais "Não fez"
- [x] Nota média de quem vendeu e de quem não vendeu
- [x] Qualidade do lead contra o resultado e nota média por faixa de resposta
- [x] Menos de 5 fichas no período devolve o aviso de poucas fichas
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `REL-01 AC02`, `REL-01 AC03`, `REL-01 AC04`, `REL-01 AC05`, `REL-01 AC06`, `REL-01 AC07`
- [x] Gate check passes: `npx tsx --test test/conv*.test.ts`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: unit
**Gate**: quick

**Commit**: `feat(readings): reading report rules`

---

### T29: Tela Leituras

**What**: Rota e tela `/admin/c/:cid/leituras` e item no menu.
**Where**: `src/routes/conversations.ts` e `src/views/conversations.ts` (modificar)
**Depends on**: T28
**Reuses**: `adminNav`
**Requirement**: REL-01

**Done when**:

- [x] A tela mostra quantas conversas têm ficha e a nota média, mais as tabelas do relatório
- [x] Período com De/até e os atalhos, como na tela Atendimento
- [x] Estado vazio sem fichas; aviso com menos de 5
- [x] Usuário de loja recebe acesso negado
- [x] Os testes dos critérios levam estes nomes, um teste por nome: `REL-01 AC01`
- [x] Gate check passes: `npm test`
- [x] Nenhum teste existente foi apagado, pulado ou enfraquecido

**Tests**: integration
**Gate**: full

**Commit**: `feat(admin): readings screen`

---

### Phase 7: Documentos

### T30: Documentos e textos

**What**: `PRODUCT.md`, `README.md`, `.env.example` e os textos da interface deixam de dizer que o texto nunca é guardado.
**Where**: `PRODUCT.md`
**Depends on**: T29
**Reuses**: `AD-002`
**Requirement**: ARQ-01

**Done when**:

- [x] `PRODUCT.md` troca "O texto das conversas nunca é guardado" pela regra do modo "Conteúdo" e mantém a privacidade como princípio
- [x] `README.md` explica os três modos, `CONVERSATION_KEY`, a retenção de 60 dias, o que fica fora do backup e o risco de snapshots do volume
- [x] Nenhum texto da interface diz que as conversas não são guardadas para lojas em "Conteúdo"
- [x] Build, tipos e todos os testes passam
- [x] Gate check passes: `npm run build; npm run typecheck; npm test`

**Tests**: none
**Gate**: build

**Commit**: `docs: conversation archive and privacy`

---

## Checks

**C1** - WHERE a loja está em "Só horários" ou "Conteúdo", WHEN uma mensagem individual enviada ou recebida chega pela conexão Baileys THEN the system SHALL registrar remetente (cliente ou loja), horário e tipo (texto, áudio, imagem, vídeo, documento, figurinha ou outro). (MSG-01, AC 1)
Proof: run unit | ✔ MSG-01 AC01

**C2** - WHERE a loja está em "Desligado", the system SHALL não registrar nenhuma mensagem. (MSG-01, AC 2)
Proof: run unit | ✔ MSG-01 AC02

**C3** - The system SHALL ignorar mensagens de grupos, status, listas de transmissão e newsletters. (MSG-01, AC 3)
Proof: run unit | ✔ MSG-01 AC03

**C4** - IF a mensagem do cliente vem de uma conversa antiga e não traz ref THEN the system SHALL não registrá-la. (MSG-01, AC 4)
Proof: run unit | ✔ MSG-01 AC04

**C5** - WHEN a mensagem do cliente traz ref THEN the system SHALL registrá-la, mesmo que o número tenha histórico anterior. (MSG-01, AC 5)
Proof: run unit | ✔ MSG-01 AC05

**C6** - IF a mensagem da loja é para um número cuja conversa é antiga e sem contato THEN the system SHALL não registrá-la. (MSG-01, AC 6)
Proof: run unit | ✔ MSG-01 AC06

**C7** - WHEN a loja manda mensagem para um número novo, sem contato e sem histórico THEN the system SHALL abrir a conversa sem criar contato. (MSG-01, AC 7)
Proof: run unit | ✔ MSG-01 AC07

**C8** - IF a mesma mensagem (mesmo id do WhatsApp) chega mais de uma vez THEN the system SHALL registrá-la uma só vez. (MSG-01, AC 8)
Proof: run unit | ✔ MSG-01 AC08

**C9** - IF a mensagem é mais antiga que o limite de idade já aplicado às mensagens recebidas THEN the system SHALL não registrá-la, seja do cliente ou da loja. (MSG-01, AC 9)
Proof: run unit | ✔ MSG-01 AC09

**C10** - WHEN uma mensagem da loja é registrada THEN the system SHALL manter intactos o contato, o funil, as vendas, a data da última mensagem do contato e a exportação. (MSG-01, AC 10)
Proof: run unit | ✔ MSG-01 AC10

**C11** - IF o remetente é um número sem telefone resolvido THEN the system SHALL não registrar a mensagem e manter o aviso `lid-sem-telefone` no log. (MSG-01, AC 11)
Proof: run unit | ✔ MSG-01 AC11

**C12** - WHEN o gestor abre "Atendimento" no menu do cliente THEN the system SHALL mostrar as métricas das conversas cuja primeira mensagem do cliente caiu no período, padrão últimos 30 dias. (MET-01, AC 1)
Proof: run unit | ✔ MET-01 AC01

**C13** - The system SHALL permitir escolher o período com "De / até" e com os atalhos Ontem, 7 dias e 30 dias. (MET-01, AC 2)
Proof: run unit | ✔ MET-01 AC02

**C14** - The system SHALL mostrar quantas conversas caíram em cada faixa do tempo da primeira resposta: até 5 min, 5 a 30 min, 30 min a 2 h, mais de 2 h e sem resposta. (MET-01, AC 3)
Proof: run unit | ✔ MET-01 AC03

**C15** - WHEN a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente THEN the system SHALL contar a conversa como "sem resposta". (MET-01, AC 4)
Proof: run unit | ✔ MET-01 AC04

**C16** - The system SHALL mostrar a mediana do tempo da primeira resposta. (MET-01, AC 5)
Proof: run unit | ✔ MET-01 AC05

**C17** - The system SHALL separar as conversas que começaram dentro do horário comercial das que começaram fora, cada grupo com suas faixas. (MET-01, AC 6)
Proof: run unit | ✔ MET-01 AC06

**C18** - The system SHALL mostrar quantas conversas pararam (última mensagem há mais de 24 h) com a última palavra da loja e quantas com a última palavra do cliente. (MET-01, AC 7)
Proof: run unit | ✔ MET-01 AC07

**C19** - WHEN a loja manda uma mensagem 24 h ou mais depois da última do cliente, sem resposta dele no intervalo, THEN the system SHALL contá-la como follow-up, e mostrar o total de follow-ups e quantas conversas tiveram pelo menos um. (MET-01, AC 8)
Proof: run unit | ✔ MET-01 AC08

**C20** - The system SHALL mostrar, para cada faixa de resposta, quantas conversas viraram "vendeu", "não comprou" e "aberto". (MET-01, AC 9)
Proof: run unit | ✔ MET-01 AC09

**C21** - The system SHALL permitir ver as mesmas contagens por origem (anúncio, site, maps, indicação, passou na frente, desconhecida) e por campanha. (MET-01, AC 10)
Proof: run unit | ✔ MET-01 AC10

**C22** - WHERE existem conversas sem contato (iniciadas pela loja), the system SHALL contá-las nas métricas de resposta e deixá-las fora do cruzamento com venda e origem. (MET-01, AC 11)
Proof: run unit | ✔ MET-01 AC11

**C23** - The system SHALL mostrar a data desde a qual a loja tem mensagens registradas. (MET-01, AC 12)
Proof: run unit | ✔ MET-01 AC12

**C24** - IF a loja está em "Desligado" ou não tem conversas no período THEN the system SHALL mostrar um estado vazio dizendo o que ligar ou que não há conversas. (MET-01, AC 13)
Proof: run unit | ✔ MET-01 AC13

**C25** - WHEN o gestor muda uma loja para "Conteúdo" THEN the system SHALL exigir a marcação "a loja autorizou guardar as conversas" e registrar quem marcou e quando. (ARQ-01, AC 1)
Proof: run unit | ✔ ARQ-01 AC01

**C26** - IF `CONVERSATION_KEY` não está definida THEN the system SHALL impedir "Conteúdo" e mostrar o aviso no cadastro da loja. (ARQ-01, AC 2)
Proof: run unit | ✔ ARQ-01 AC02

**C27** - WHERE a loja está em "Conteúdo", WHEN uma mensagem de texto é registrada THEN the system SHALL guardar o texto criptografado com AES-256-GCM, em um arquivo SQLite separado do banco principal. (ARQ-01, AC 3)
Proof: run unit | ✔ ARQ-01 AC03

**C28** - WHERE a loja está em "Conteúdo", WHEN uma mensagem de áudio ou nota de voz é registrada THEN the system SHALL baixar o áudio e guardá-lo criptografado, em um arquivo na pasta `audio/`, fora do SQLite e fora de `backups/`. (ARQ-01, AC 4)
Proof: run unit | ✔ ARQ-01 AC04

**C29** - IF o download do áudio falha THEN the system SHALL registrar a mensagem como "áudio indisponível" e seguir sem nova tentativa. (ARQ-01, AC 5)
Proof: run unit | ✔ ARQ-01 AC05

**C30** - WHEN a mensagem é imagem, vídeo, documento ou figurinha THEN the system SHALL guardar só o marcador do tipo e a legenda, se houver. (ARQ-01, AC 6)
Proof: run unit | ✔ ARQ-01 AC06

**C31** - WHEN o backup diário roda THEN the system SHALL deixar de fora o arquivo de conversas e a pasta `audio/`. (ARQ-01, AC 7)
Proof: run unit | ✔ ARQ-01 AC07

**C32** - WHILE passaram 60 dias da última mensagem de uma conversa, the system SHALL apagar o texto e os áudios dela no job diário, mantendo horários, remetentes, tipos e a ficha. (ARQ-01, AC 8)
Proof: run unit | ✔ ARQ-01 AC08

**C33** - WHEN o job de retenção roda THEN the system SHALL registrar a execução com o número de conversas e áudios apagados, como os outros jobs. (ARQ-01, AC 9)
Proof: run unit | ✔ ARQ-01 AC09

**C34** - The system SHALL não mostrar texto nem áudio no `/painel`, nos CSVs, nos relatórios nem em logs. (ARQ-01, AC 10)
Proof: run unit | ✔ ARQ-01 AC10

**C35** - WHEN o gestor baixa a loja de "Conteúdo" para outro modo e confirma THEN the system SHALL apagar todo o texto e os áudios guardados dessa loja. (ARQ-01, AC 11)
Proof: run unit | ✔ ARQ-01 AC11

**C36** - WHEN o remetente apaga uma mensagem para todos THEN the system SHALL trocar o texto por "[apagada pelo remetente]" e remover o áudio. (ARQ-01, AC 12)
Proof: run unit | ✔ ARQ-01 AC12

**C37** - WHEN o remetente edita uma mensagem de texto THEN the system SHALL guardar o texto novo no lugar do antigo. (ARQ-01, AC 13)
Proof: run unit | ✔ ARQ-01 AC13

**C38** - WHEN o gestor abre "Conversas" no menu do cliente THEN the system SHALL listar as conversas da loja, da mais recente para a mais antiga, com telefone, nome, origem, status, nota da ficha (se houver), última mensagem e quem falou por último. (LER-01, AC 1)
Proof: run unit | ✔ LER-01 AC01

**C39** - The system SHALL permitir filtrar a lista por período, origem, resultado (aberto, vendeu, não comprou), situação (sem resposta da loja, primeira resposta acima de 30 min, parada há mais de 24 h, com follow-up) e ficha (sem ficha, com ficha). (LER-01, AC 2)
Proof: run unit | ✔ LER-01 AC02

**C40** - The system SHALL permitir buscar por telefone ou nome. (LER-01, AC 3)
Proof: run unit | ✔ LER-01 AC03

**C41** - WHEN o gestor usa "Sortear conversas" com um número N (padrão 5) THEN the system SHALL mostrar N conversas do filtro atual sem ficha, escolhidas ao acaso. (LER-01, AC 4)
Proof: run unit | ✔ LER-01 AC04

**C42** - WHEN o gestor abre uma conversa THEN the system SHALL mostrar as mensagens em ordem de horário, cada uma com remetente, horário, texto, ou player de áudio, ou marcador do tipo. (LER-01, AC 5)
Proof: run unit | ✔ LER-01 AC05

**C43** - WHEN a conversa tem contato THEN the system SHALL mostrar ao lado dela origem, campanha, etapa do funil, status e valor da venda. (LER-01, AC 6)
Proof: run unit | ✔ LER-01 AC06

**C44** - IF o conteúdo da conversa já foi apagado (retenção ou limpeza) THEN the system SHALL mostrar os horários e remetentes e o aviso "Conteúdo apagado". (LER-01, AC 7)
Proof: run unit | ✔ LER-01 AC07

**C45** - WHEN o gestor aperta o play de um áudio THEN the system SHALL tocar o áudio decifrado sem guardá-lo em cache do navegador. (LER-01, AC 8)
Proof: run unit | ✔ LER-01 AC08

**C46** - IF um usuário que não é admin pede uma conversa ou um áudio THEN the system SHALL negar o acesso. (LER-01, AC 9)
Proof: run unit | ✔ LER-01 AC09

**C47** - IF a loja não está em "Conteúdo" THEN the system SHALL mostrar as conversas só com horários e remetentes, e um aviso para ligar "Conteúdo". (LER-01, AC 10)
Proof: run unit | ✔ LER-01 AC10

**C48** - WHEN o gestor usa "Limpar conversa" e confirma THEN the system SHALL apagar o texto e os áudios dessa conversa e manter horários, remetentes e ficha. (ENC-01, AC 1)
Proof: run unit | ✔ ENC-01 AC01

**C49** - WHEN o gestor usa "Ignorar contato" e confirma THEN the system SHALL apagar texto, áudios, horários, remetentes e ficha dessa conversa. (ENC-01, AC 2)
Proof: run unit | ✔ ENC-01 AC02

**C50** - WHEN uma conversa é limpa ou ignorada THEN the system SHALL deixar de registrar qualquer mensagem, do cliente ou da loja, desse número. (ENC-01, AC 3)
Proof: run unit | ✔ ENC-01 AC03

**C51** - WHEN uma conversa é limpa ou ignorada THEN the system SHALL manter o contato, o funil, as vendas e os CSVs como estão, e continuar atualizando o contato com as novas mensagens recebidas. (ENC-01, AC 4)
Proof: run unit | ✔ ENC-01 AC04

**C52** - The system SHALL pedir confirmação dizendo que a ação não pode ser desfeita. (ENC-01, AC 5)
Proof: run unit | ✔ ENC-01 AC05

**C53** - WHERE o contato aparece na lista de contatos do cliente, the system SHALL oferecer "Ignorar contato" ali e na tela da conversa. (ENC-01, AC 6)
Proof: run unit | ✔ ENC-01 AC06

**C54** - The system SHALL oferecer "Limpar conversa" na tela da conversa. (ENC-01, AC 7)
Proof: run unit | ✔ ENC-01 AC07

**C55** - IF uma mensagem do número chega enquanto a limpeza ou a exclusão está em andamento THEN the system SHALL descartá-la sem registrar. (ENC-01, AC 8)
Proof: run unit | ✔ ENC-01 AC08

**C56** - IF o número já foi limpo ou ignorado THEN the system SHALL tratar uma segunda ação como já concluída, sem erro. (ENC-01, AC 9)
Proof: run unit | ✔ ENC-01 AC09

**C57** - The system SHALL manter o bloqueio do número depois da retenção e depois da exclusão do contato. (ENC-01, AC 10)
Proof: run unit | ✔ ENC-01 AC10

**C58** - WHEN o gestor abre a tela de sistema de uma loja THEN the system SHALL mostrar o modo de análise ("Desligado", "Só horários", "Conteúdo"), padrão "Desligado". (CFG-01, AC 1)
Proof: run unit | ✔ CFG-01 AC01

**C59** - The system SHALL permitir ao gestor definir e alterar o horário comercial da loja nessa tela, dia a dia, com início e fim ou "fechado", padrão segunda a sábado das 8h às 18h. (CFG-01, AC 2)
Proof: run unit | ✔ CFG-01 AC02

**C60** - WHEN o gestor altera o horário comercial THEN the system SHALL usar o novo horário em todas as métricas de "Atendimento", inclusive das conversas já registradas. (CFG-01, AC 3)
Proof: run unit | ✔ CFG-01 AC03

**C61** - WHEN o gestor muda o modo THEN the system SHALL passar a valer só para as mensagens seguintes, sem apagar o que já foi registrado, salvo o que a história "Guardar texto e áudio" manda apagar. (CFG-01, AC 4)
Proof: run unit | ✔ CFG-01 AC04

**C62** - IF o horário informado tem início depois do fim THEN the system SHALL recusar e mostrar o erro. (CFG-01, AC 5)
Proof: run unit | ✔ CFG-01 AC05

**C63** - The system SHALL mostrar na tela de sistema a data da última mensagem registrada e quantos áudios ficaram indisponíveis nos últimos 7 dias. (CFG-01, AC 6)
Proof: run unit | ✔ CFG-01 AC06

**C64** - WHEN o gestor abre uma conversa THEN the system SHALL mostrar a ficha ao lado das mensagens. (FIC-01, AC 1)
Proof: run unit | ✔ FIC-01 AC01

**C65** - The system SHALL oferecer na ficha: qualidade do lead (bom, médio, ruim), motivo de perda (uma escolha), objeções (várias), seis critérios (abertura, descoberta, oferta, objeções, condução, follow-up) com Fez, Parcial, Não fez ou Não se aplica, os marcadores "Bom exemplo" e "Precisa de treinamento", e uma observação de até 2000 caracteres. (FIC-01, AC 2)
Proof: run unit | ✔ FIC-01 AC02

**C66** - The system SHALL calcular a nota da ficha com Fez = 2, Parcial = 1 e Não fez = 0, deixando "Não se aplica" fora do total e do máximo, e mostrá-la como pontos/máximo. (FIC-01, AC 3)
Proof: run unit | ✔ FIC-01 AC03

**C67** - WHERE a conversa tem uma venda registrada, the system SHALL ocultar o motivo de perda. (FIC-01, AC 4)
Proof: run unit | ✔ FIC-01 AC04

**C68** - WHEN o gestor salva a ficha THEN the system SHALL guardar a data e permitir editá-la depois. (FIC-01, AC 5)
Proof: run unit | ✔ FIC-01 AC05

**C69** - WHILE o conteúdo da conversa foi apagado, the system SHALL manter a ficha e deixá-la editável. (FIC-01, AC 6)
Proof: run unit | ✔ FIC-01 AC06

**C70** - The system SHALL permitir ao gestor adicionar, renomear e ocultar motivos de perda e objeções, e renomear os critérios, em uma tela do `/admin`. (FIC-01, AC 7)
Proof: run unit | ✔ FIC-01 AC07

**C71** - IF um motivo ou objeção em uso é removido THEN the system SHALL apenas ocultá-lo das novas fichas, mantendo-o nas fichas já feitas. (FIC-01, AC 8)
Proof: run unit | ✔ FIC-01 AC08

**C72** - WHERE a conversa não tem contato, the system SHALL aceitar a ficha do mesmo jeito. (FIC-01, AC 9)
Proof: run unit | ✔ FIC-01 AC09

**C73** - WHEN o gestor abre "Leituras" no menu do cliente THEN the system SHALL mostrar, para o período, quantas conversas têm ficha e a nota média. (REL-01, AC 1)
Proof: run unit | ✔ REL-01 AC01

**C74** - The system SHALL mostrar a contagem de cada motivo de perda e de cada objeção. (REL-01, AC 2)
Proof: run unit | ✔ REL-01 AC02

**C75** - The system SHALL mostrar, para cada critério, a parcela de conversas em Fez, Parcial e Não fez, e apontar o critério com mais "Não fez". (REL-01, AC 3)
Proof: run unit | ✔ REL-01 AC03

**C76** - The system SHALL mostrar a nota média das conversas que viraram venda e das que não viraram. (REL-01, AC 4)
Proof: run unit | ✔ REL-01 AC04

**C77** - The system SHALL mostrar a qualidade do lead contra o resultado (vendeu, não comprou, aberto). (REL-01, AC 5)
Proof: run unit | ✔ REL-01 AC05

**C78** - The system SHALL mostrar a nota média por faixa de tempo da primeira resposta. (REL-01, AC 6)
Proof: run unit | ✔ REL-01 AC06

**C79** - IF o período tem menos de 5 fichas THEN the system SHALL avisar que há poucas fichas para tirar conclusões. (REL-01, AC 7)
Proof: run unit | ✔ REL-01 AC07

**C80** - a loja recebe uma rajada de mensagens iguais reenviadas pelo WhatsApp THEN the system SHALL gravar uma só. (MSG-01, edge case 1)
Proof: run unit | ✔ EDGE-01

**C81** - o disco ou a pasta `audio/` não aceita gravação THEN the system SHALL registrar a mensagem como "áudio indisponível" e seguir. (ARQ-01, edge case 2)
Proof: run unit | ✔ EDGE-02

**C82** - a descriptografia de um texto ou áudio falha (chave trocada) THEN the system SHALL mostrar "Conteúdo ilegível" naquela mensagem e continuar mostrando as outras. (ARQ-01, edge case 3)
Proof: run unit | ✔ EDGE-03

**C83** - o gestor troca `CONVERSATION_KEY` THEN the system SHALL mostrar "Conteúdo ilegível" no conteúdo guardado com a chave antiga até a retenção apagá-lo, e o `.env.example` SHALL dizer isso. (ARQ-01, edge case 4)
Proof: run unit | ✔ EDGE-04

**C84** - uma conversa tem milhares de mensagens THEN the system SHALL mostrar as mais recentes primeiro com paginação de 200 mensagens. (LER-01, edge case 5)
Proof: run unit | ✔ EDGE-05

**C85** - um contato é apagado pela CLI `purge-old-contacts` THEN the system SHALL manter as mensagens, a ficha e o bloqueio do número. (ENC-01, edge case 6)
Proof: run unit | ✔ EDGE-06

---

## Handoff

The feature's live state, written as it happens - a compaction gives no warning.

**Settled mid-build:** T3: `test/orcamentoMigration.test.ts` presumia que a 0009 é a última migração; ele passa a aplicar só o que vem antes da 0009 e depois a 0009, com as mesmas verificações. Mudança feita sem perguntar, porque qualquer migração nova a exigiria; avisar o usuário no relatório.
**Dispatched:** none (no sub-agent: the user did not ask for one; the verification is marked degraded)
**Walked:** none
