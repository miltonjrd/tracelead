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

### AD-003
- **Decision**: O painel da loja migra para Next.js tela a tela. A etapa 1 leva Contatos, menu, visual e alertas, com o visual de hoje; a versão do Fastify de cada tela sai no mesmo commit em que o Caddy passa a rota ao Next. O Next também traz "N novos contatos" sem mover a lista e filtros que o navegador lembra, inclusive ao voltar pelo menu.
- **Reason**: Pergunta "Quais telas do /painel entram na primeira etapa?": "Contatos, menu, visual e alertas (Recomendado)". "Como deve ficar o visual?": "Igual ao atual (Recomendado)". "Como o painel migrado entra no ar?": "Tela a tela pelo Caddy (Recomendado)". Interatividade: "Lista se atualiza sozinha", "Vendeu / Não comprou sem recarregar" e "Filtros não se desfazem, mesmo com carregamento completo da tela"; filtros: "Também ao voltar pelo menu (Recomendado)"; contato novo: "Aviso "N novos contatos" (Recomendado)".
- **Trade-off**: Durante a migração o menu existe em duas implementações, a do Fastify e a do Next, e a etapa tem de provar que são iguais. AD-001 continua valendo: o Fastify segue como worker e serve as telas ainda não migradas.
- **Scope**: next-panel-contacts e as etapas seguintes da migração do painel.
- **Date**: 2026-12-01
- **Status**: active (AD-003)

## Handoff

- **Feature**: next-panel-contacts (`.specs/features/next-panel-contacts`)
- **Phase / Task**: fechada em 2026-12-02; `validate_verification.py next-panel-contacts` saiu com 0
- **Completed**: T1-T38, Verifier (7 achados corrigidos), telas iguais às capturas; 84 provas verdes em 9e44d2a
- **In-progress** (file:line): none
- **Next step**: publicar só com o aval do usuário; depois, especificar a etapa 2 (Resultados e Funil)
- **Blockers**: nenhum
- **Open points**: "Alterar origem" não grava ao escolher "Site" em contato "Anúncio" sem clique; o aviso de contatos novos recarrega a página; assumptions com confirmed = n na spec.md; texto novo "Esse contato já foi marcado como vendido." sem confirmação do usuário; segunda venda numa aba desatualizada não grava, mas o aviso mostra o valor digitado nela com "Desfazer"
- **Uncommitted files**: none
- **Branch**: feat/nextjs-spike
