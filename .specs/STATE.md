# State

## Decisions

### AD-001
- **Decision**: Every WhatsApp message source enters through `handleInboundMessage`; `clients.whatsapp_mode` (`baileys` | `cloud`) picks the source per client, and Baileys runs in-process with its auth state in SQLite.
- **Reason**: 1 to 5 stores, single-process app with SQLite; a separate worker or Evolution/WAHA would bring back the setup the feature removes.
- **Trade-off**: A Baileys failure shares the HTTP process; moving to a worker later means extracting `WhatsAppSessions`.
- **Scope**: whatsapp-baileys and any future WhatsApp source.
- **Date**: 2026-10-31
- **Status**: active

### AD-002
- **Decision**: Stores that the admin switches to "Conteúdo" keep the text and audio of their 1:1 chats, encrypted, for 60 days after the last message, readable only in `/admin`. This reverses the earlier rule "o texto das conversas nunca é guardado" for those stores.
- **Reason**: The admin reads the conversations by hand to judge each store's sales process; user: "1. B" (arquivo de conversas no TraceLead) and "pode ser 60 dias".
- **Trade-off**: The product no longer promises "não guardamos conversas" for opted-in stores; the contract, LGPD notice and UI copy have to say so. Audio never reaches SQLite or the backup.
- **Scope**: conversation-analysis and anything that reads the archive.
- **Date**: 2026-11-23
- **Status**: active

## Handoff
