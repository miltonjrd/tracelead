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

### AD-004
- **Decision**: A 390 px, o /admin corrige campos sobrepostos ou além da borda, nas telas da etapa next-admin-rest e em Novo cliente e Vendas, mesmo que a captura de hoje os mostre assim. A 1280 px, a coluna lateral da ficha deixa de passar 4 px da borda.
- **Reason**: Pergunta "No celular (390 px), Novo cliente e Vendas têm campos sobrepostos e passando da borda, mantidos na etapa anterior. O que fazer com isso e com casos iguais nas telas desta etapa?": "Corrigir todos (Recomendado)". Pergunta "a 1280 px, a coluna lateral da ficha também passa 4 px da borda... Corrijo junto?": "Sim para os 4px".
- **Trade-off**: Nesses pontos a tela deixa de ser comparável pixel a pixel com a do Fastify.
- **Scope**: next-admin-rest e telas do /admin.
- **Date**: 2026-12-03
- **Status**: active (AD-004)

### AD-005
- **Decision**: A sobreposição de campos a 1280 px em Sistema e Conversas é consertada. As capturas que registram estouro lateral (conversa-desktop, conversas-mobile, sistema-mobile) são refeitas com a tela consertada, na largura da janela.
- **Reason**: Recomendações apresentadas ao usuário ("Sobreposição a 1280 px... Recomendo consertar"; "Três fotos: recomendo aceitar a diferença de largura como parte do conserto e refazer essas capturas"); resposta: "Decisoes: faz suas recomendações".
- **Trade-off**: Essas telas deixam de ser comparáveis com as do Fastify nesses pontos.
- **Scope**: next-admin-rest.
- **Date**: 2026-12-03
- **Status**: active (AD-005)

### AD-006
- **Decision**: No Next, `/login` e `/senha` mantêm o digitado depois de um erro. A etapa também remove o HTML e o HTMX do Fastify que ficam sem uso; sobra só a página mínima de erro.
- **Reason**: Pergunta "Hoje, quando o login ou a troca de senha falha, a página recarrega com todos os campos vazios. Como deve ficar no Next, que não recarrega?": "Manter o digitado (Recomendado)". Pergunta sobre o código antigo, "O que entra nesta etapa?": "Converter e limpar tudo (Recomendado)".
- **Trade-off**: As telas de erro deixam de ser comparáveis campo a campo com as do Fastify.
- **Scope**: next-login.
- **Date**: 2026-12-26
- **Status**: active (AD-006)

## Handoff

- **Feature**: next-admin-rest (`.specs/features/next-admin-rest`)
- **Phase / Task**: fechada em 2026-12-03; `validate_verification.py next-admin-rest` saiu com 0
- **Completed**: T1-T16, percurso, Verifier, decisões AD-004 e AD-005, telas 14/14; 67 provas verdes em 6de9a7b
- **In-progress** (file:line): none
- **Next step**: publicar as etapas só com o aval do usuário
- **Blockers**: nenhum
- **Open points**: limite de 3 s ao worker; contacts-filters-in-place sem provas e Verifier
- **Uncommitted files**: none
- **Branch**: feat/nextjs-spike
