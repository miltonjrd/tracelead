# O resto do /admin no Next screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 1

Pictures retaken at 364d00e after `npm run web:build`, Chromium, 1280x800 and 390x844 at 1x, full page, on `startAdmin` with a temporary database and the walk seed.

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/exportacoes-desktop.running.png` | `captures/exportacoes-desktop.png` | matches | none |
| `captures/exportacoes-mobile.running.png` | `captures/exportacoes-mobile.png` | matches | none |
| `captures/sistema-desktop.running.png` | `captures/sistema-desktop.png` | diverges | 2 rows differ |
| `captures/sistema-mobile.running.png` | `captures/sistema-mobile.png` | matches | none |
| `captures/atendimento-desktop.running.png` | `captures/atendimento-desktop.png` | matches | none |
| `captures/atendimento-mobile.running.png` | `captures/atendimento-mobile.png` | matches | none |
| `captures/conversas-desktop.running.png` | `captures/conversas-desktop.png` | diverges | 1 row differs |
| `captures/conversas-mobile.running.png` | `captures/conversas-mobile.png` | matches | none |
| `captures/conversa-desktop.running.png` | `captures/conversa-desktop.png` | matches | none |
| `captures/conversa-mobile.running.png` | `captures/conversa-mobile.png` | matches | none |
| `captures/leituras-desktop.running.png` | `captures/leituras-desktop.png` | matches | none |
| `captures/leituras-mobile.running.png` | `captures/leituras-mobile.png` | matches | none |
| `captures/opcoes-desktop.running.png` | `captures/opcoes-desktop.png` | matches | none |
| `captures/opcoes-mobile.running.png` | `captures/opcoes-mobile.png` | matches | none |

### `captures/exportacoes-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Exportações` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Exportações para o Google Ads` | same |  |
| two cards side by side: `Leads`, `Vendas` | same |  |
| each card: count `0`, sentence with the conversion name, disabled `Gerar arquivo` | same |  |
| three explanatory paragraphs (without click id; how to upload; gbraid/wbraid) | same |  |
| section label `ARQUIVOS GERADOS` | same |  |
| table header: Arquivo, Tipo, Linhas, Valor, Gerado, Status, action column | same |  |
| row 1: file link, Lead, 1, —, date, `Importado`, no button | same | dates, times and the file or script identifiers follow the day and the run |
| row 2: file link, Lead, 1, —, date, `Aguardando upload`, button `Marcar importado` | same | dates, times and the file or script identifiers follow the day and the run |

### `captures/exportacoes-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title on one line | same |  |
| cards `Leads` and `Vendas` stacked, each with count, sentence and disabled `Gerar arquivo` | same |  |
| three explanatory paragraphs | same |  |
| section label `ARQUIVOS GERADOS` | same |  |
| table scrolls inside its frame, cut at the `Gerado` column; header Arquivo, Tipo, Linhas, Valor, Gerado | same |  |
| two rows with the file name broken in three lines | same | dates, times and the file or script identifiers follow the day and the run |

### `captures/sistema-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Sistema` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Sistema` | same |  |
| card `Instalação no site`: instruction with inline code, script block | same | address and client key are sample data |
| card `WhatsApp (Baileys)`: `Conexão`, chip `Desconectado`, sentence about `/painel/whatsapp` | same |  |
| card `Gasto do Google Ads`: disabled `Sincronizar agora`, `Credenciais da API` chip `faltando`, `Customer ID deste cliente` | same |  |
| sentence `Roda todo dia às 6h…` and table Quando, Status, Detalhe with chip `erro`, `invalid_grant` | same | dates, times and the file or script identifiers follow the day and the run |
| card `Configuração do Google Ads deste cliente`: title and intro with inline code | same |  |
| eight config fields with these labels and values, five in the first row and three in the second | same |  |
| config fields: width and overlap at 1280 px | differs | The capture draws the inputs at a fixed width, overlapping their neighbours, with `OAuth client secret` passing the card edge. The picture draws narrower inputs, separated, all inside the card. `Differences from the source` lists this fix only for 390 px. |
| placeholder `usa o padrão do servidor` (Developer token, OAuth client secret, Refresh token) | differs | Cut off as `usa o padrão do servidc`; the capture shows the whole text. |
| sentence about secret fields with the `google-auth` command | same |  |
| buttons `Salvar` and `Voltar ao padrão do servidor` | same |  |
| card `Análise de conversas`: intro, `Modo`, three radios with descriptions, `Conteúdo` selected | same |  |
| authorization sentence and unchecked `Estou ciente…` box | same | dates, times and the file or script identifiers follow the day and the run |
| label `HORÁRIO COMERCIAL` and its sentence | same |  |
| hours table: Dia, Início, Fim, Fechado; Segunda to Domingo; only Domingo checked | same |  |
| label `ALERTA DE LEAD SEM RESPOSTA`, field `Prazo do alerta…` = 30, `Salvar` | same |  |
| lines `Última mensagem registrada`, `Áudios indisponíveis nos últimos 7 dias` 0 | same | dates, times and the file or script identifiers follow the day and the run |
| label `RETENÇÃO`, sentence, table with `ok`, `0 conversas apagadas` | same | dates, times and the file or script identifiers follow the day and the run |
| card `Backup do banco`: `Fazer backup agora`, sentence, table with `ok` and file | same | dates, times and the file or script identifiers follow the day and the run |

### `captures/sistema-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title `Sistema` | same |  |
| card `Instalação no site`: instruction with inline code, script block | same | address and client key are sample data |
| card `WhatsApp (Baileys)`: `Conexão`, chip `Desconectado`, sentence about `/painel/whatsapp` | same |  |
| card `Gasto do Google Ads`: disabled `Sincronizar agora`, `Credenciais da API` chip `faltando`, `Customer ID deste cliente` | same |  |
| sentence `Roda todo dia às 6h…` and table Quando, Status, Detalhe with chip `erro`, `invalid_grant` | same | dates, times and the file or script identifiers follow the day and the run |
| card `Configuração do Google Ads deste cliente`: title and intro with inline code | same |  |
| eight config fields in two columns, four rows | same | listed difference (AD-004): no overlap, inside the card; the placeholder is cut as `usa o padrão do serv` in the narrower input |
| sentence about secret fields with the `google-auth` command | same |  |
| buttons `Salvar` and `Voltar ao padrão do servidor` | same |  |
| card `Análise de conversas`: intro, `Modo`, three radios with descriptions, `Conteúdo` selected | same |  |
| authorization sentence and unchecked `Estou ciente…` box | same | dates, times and the file or script identifiers follow the day and the run |
| label `HORÁRIO COMERCIAL` and its sentence | same |  |
| hours table: Dia, Início, Fim, Fechado; Segunda to Domingo; only Domingo checked | same |  |
| label `ALERTA DE LEAD SEM RESPOSTA`, field `Prazo do alerta…` = 30, `Salvar` | same |  |
| lines `Última mensagem registrada`, `Áudios indisponíveis nos últimos 7 dias` 0 | same | dates, times and the file or script identifiers follow the day and the run |
| label `RETENÇÃO`, sentence, table with `ok`, `0 conversas apagadas` | same | dates, times and the file or script identifiers follow the day and the run |
| card `Backup do banco`: `Fazer backup agora`, sentence, table with `ok` and file | same | dates, times and the file or script identifiers follow the day and the run |
| hours table scrolls inside its frame, cut at `Fim` | same |  |
| page within 390 px | same | listed difference: the capture is 398 px wide, the picture 390 px |

### `captures/atendimento-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Atendimento` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Atendimento` and period switch Ontem, 7 dias, `30 dias` selected | same |  |
| fields `De`, `Até` and button `Ver` | same |  |
| sentence `Há mensagens registradas desde …` | same | dates, times and the file or script identifiers follow the day and the run |
| four number cards: Conversas 4, Mediana 24 min, Sem resposta 1, follow-up 0 | same |  |
| `Tempo da primeira resposta` table: three columns, five buckets | same |  |
| sentence defining `Sem resposta` | same |  |
| two tables `Começaram no horário comercial (n)` and `fora do horário (n)` | same | counts follow the clock of the seed (0/4 in the capture, 1/3 here); `—` for an empty group becomes percentages |
| sentence with link `Sistema` | same |  |
| `Paradas e follow-up`: four label and value lines | same |  |
| `Resposta e resultado` table: Vendeu, Não comprou, Aberto; three rows | same |  |
| `Por origem` table: five buckets; Desconhecido, Anúncio | same |  |
| `Por campanha` table: (sem campanha), Pesquisa - Orçamento | same |  |
| arrangement: cards three and one; the two schedule tables side by side | same |  |

### `captures/atendimento-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, `Atend` underlined | same | picture taken on opening the address; see Notes |
| title `Atendimento` and period switch Ontem, 7 dias, `30 dias` selected | same |  |
| fields `De`, `Até` and button `Ver` | same |  |
| sentence `Há mensagens registradas desde …` | same | dates, times and the file or script identifiers follow the day and the run |
| four number cards: Conversas 4, Mediana 24 min, Sem resposta 1, follow-up 0 | same |  |
| `Tempo da primeira resposta` table: three columns, five buckets | same |  |
| sentence defining `Sem resposta` | same |  |
| two tables `Começaram no horário comercial (n)` and `fora do horário (n)` | same | counts follow the clock of the seed (0/4 in the capture, 1/3 here); `—` for an empty group becomes percentages |
| sentence with link `Sistema` | same |  |
| `Paradas e follow-up`: four label and value lines | same |  |
| `Resposta e resultado` table: Vendeu, Não comprou, Aberto; three rows | same |  |
| `Por origem` table: five buckets; Desconhecido, Anúncio | same |  |
| `Por campanha` table: (sem campanha), Pesquisa - Orçamento | same |  |
| arrangement: `Ver` on its own line, cards two by two, tables stacked, wide tables cut inside their frames | same |  |

### `captures/conversas-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Conversas` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Conversas` and button `Opções da ficha` on the right | same |  |
| filter card: Buscar telefone ou nome, Última mensagem de, até, Origem, Resultado, Situação, Ficha, in this order | same |  |
| filter grid: five fields in the first row, two in the second | same |  |
| filter fields: width and overlap at 1280 px | differs | The capture draws `Buscar` under `Última mensagem de` and `Situação` under `Ficha` (overlap). The picture draws the four inputs narrower and separated. `Differences from the source` lists this fix only for 390 px. |
| buttons `Filtrar`, `Limpar filtros`; `Sortear [5] conversas sem ficha`; `Sortear conversas` | same |  |
| sentence `4 conversas, da mais recente para a mais antiga.` | same |  |
| table: Contato, Origem, Resultado, Ficha, Última mensagem, Falou por último | same |  |
| four rows: name link and phone, origin and campaign, Aberto, note or `sem ficha`, date, who spoke last | same | dates, times and the file or script identifiers follow the day and the run |

### `captures/conversas-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title `Conversas` and button `Opções da ficha` on the right | same |  |
| filter card: Buscar telefone ou nome, Última mensagem de, até, Origem, Resultado, Situação, Ficha, in this order | same |  |
| filter grid in two columns | same | listed difference (AD-004): no overlap, `Situação` inside the card, page 390 px (capture 460 px) |
| buttons `Filtrar`, `Limpar filtros`; `Sortear [5] conversas sem ficha`; `Sortear conversas` | same |  |
| sentence `4 conversas, da mais recente para a mais antiga.` | same |  |
| buttons wrap: `Sortear conversas` on its own line | same |  |
| table scrolls inside its frame, cut at `Ficha`; four rows | same |  |

### `captures/conversa-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Conversas` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Maria Souza` and `← Conversas` on the right | same |  |
| four bubbles: client left and white, store right and green; sender and time | same | dates, times and the file or script identifiers follow the day and the run |
| audio bubble: native player and `8 s` | same |  |
| `4 mensagens registradas. Página 1 de 1.` | same |  |
| card `Contato`: Telefone, Origem, Campanha, Etapa do funil, Status, Venda | same |  |
| card `Ficha de leitura`: chip `Nota 6/12`, saved-at sentence | same | dates, times and the file or script identifiers follow the day and the run |
| `Qualidade do lead`: four radios, `Bom` | same |  |
| `Motivo de perda` select `Preço` | same |  |
| `Objeções`: seven boxes, first checked | same |  |
| `Atendimento da loja`: six criteria, five radios each with the same one selected | same | consequence of the narrower column: wraps as `— Fez Parcial` / `Não fez Não se aplica`; the capture wraps `— Fez Parcial Não fez` / `Não se aplica` |
| `Bom exemplo` checked, `Precisa de treinamento` unchecked | same |  |
| `Observação` textarea with text | same |  |
| button `Salvar ficha` | same |  |
| card `Encerrar análise`: sentence, `Limpar conversa`, `Ignorar contato` in red | same |  |
| two columns: messages left, side cards right | same | listed difference (AD-004): side column ends at x=1214, aligned with `← Conversas`. It is 304 px wide; in the capture 374 px, ending at 1284. Messages column unchanged. See Notes |

### `captures/conversa-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title `Maria Souza` and `← Conversas` on the right | same |  |
| four bubbles: client left and white, store right and green; sender and time | same | dates, times and the file or script identifiers follow the day and the run |
| audio bubble: native player and `8 s` | same |  |
| `4 mensagens registradas. Página 1 de 1.` | same |  |
| card `Contato`: Telefone, Origem, Campanha, Etapa do funil, Status, Venda | same |  |
| card `Ficha de leitura`: chip `Nota 6/12`, saved-at sentence | same | dates, times and the file or script identifiers follow the day and the run |
| `Qualidade do lead`: four radios, `Bom` | same |  |
| `Motivo de perda` select `Preço` | same |  |
| `Objeções`: seven boxes, first checked | same |  |
| `Atendimento da loja`: six criteria, four radios then `Não se aplica` | same |  |
| `Bom exemplo` checked, `Precisa de treinamento` unchecked | same |  |
| `Observação` textarea with text | same |  |
| button `Salvar ficha` | same |  |
| card `Encerrar análise`: sentence, `Limpar conversa`, `Ignorar contato` in red | same |  |
| single column: messages, Contato, Ficha, Encerrar | same | listed difference (AD-004): cards and store bubbles keep a right margin |

### `captures/leituras-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Leituras` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Leituras` and period switch, `30 dias` selected | same |  |
| `De`, `Até`, `Ver` | same |  |
| red notice `Poucas fichas neste período (2, menos de 5)…` | same |  |
| four number cards: 2, 50%, —, 50% | same |  |
| sentence on how the note counts, link `Opções da ficha` | same |  |
| `Motivos de perda` table: Preço 2 | same |  |
| `Objeções` table: Preço alto ou pediu desconto 2 | same |  |
| `Critérios de atendimento` table: six criteria with percentages | same |  |
| `Condução` row highlighted with chip `mais “não fez”` | same |  |
| sentence naming `Condução`: 1 de 2 fichas | same |  |
| `Qualidade do lead e resultado` table: four rows | same |  |
| `Nota média por tempo da primeira resposta` table: five rows | same |  |
| cards three and one | same |  |

### `captures/leituras-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title `Leituras` and period switch, `30 dias` selected | same |  |
| `De`, `Até`, `Ver` | same |  |
| red notice `Poucas fichas neste período (2, menos de 5)…` | same |  |
| four number cards: 2, 50%, —, 50% | same |  |
| sentence on how the note counts, link `Opções da ficha` | same |  |
| `Motivos de perda` table: Preço 2 | same |  |
| `Objeções` table: Preço alto ou pediu desconto 2 | same |  |
| `Critérios de atendimento` table: six criteria with percentages | same |  |
| `Condução` row highlighted with chip `mais “não fez”` | same |  |
| sentence naming `Condução`: 1 de 2 fichas | same |  |
| `Qualidade do lead e resultado` table: four rows | same |  |
| `Nota média por tempo da primeira resposta` table: five rows | same |  |
| cards two by two; criteria table cut inside its frame | same |  |

### `captures/opcoes-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: brand `TraceLead`; Clientes, Sem resposta `1`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema, in this order | same |  |
| sidebar: `Conversas` marked (tint and green bar) | same |  |
| sidebar foot: divider, `admin`, `Trocar senha`, `Sair` | same |  |
| title `Opções da ficha` and `← Conversas` | same |  |
| sentence: lists apply to every store | same |  |
| card `Motivos de perda`: sentence; nine items with input, `Renomear`, `Ocultar`, use count | same |  |
| `Novo item` and `Adicionar` under Motivos | same |  |
| card `Objeções`: sentence; seven items with the same controls | same |  |
| `Novo item` and `Adicionar` under Objeções | same |  |
| card `Critérios de atendimento`: sentence; six items with input, `Renomear`, `Em 2 fichas`; no `Ocultar`, no add field | same |  |
| long names cut inside their inputs, as in the capture | same |  |
| each item on one row | same |  |

### `captures/opcoes-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: brand `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `1`, Relatório, `Atend` cut at the right edge, no item underlined in the visible part | same | picture taken on opening the address; see Notes |
| title `Opções da ficha` and `← Conversas` | same |  |
| sentence: lists apply to every store | same |  |
| card `Motivos de perda`: sentence; nine items with input, `Renomear`, `Ocultar`, use count | same |  |
| `Novo item` and `Adicionar` under Motivos | same |  |
| card `Objeções`: sentence; seven items with the same controls | same |  |
| `Novo item` and `Adicionar` under Objeções | same |  |
| card `Critérios de atendimento`: sentence; six items with input, `Renomear`, `Em 2 fichas`; no `Ocultar`, no add field | same |  |
| long names cut inside their inputs, as in the capture | same |  |
| `Ocultar` and the count wrap under the input | same |  |

## Notes

- The three `differs` rows are one subject: at 1280 px the Next also removes the field overlap that the captures of Sistema and Conversas draw. The result looks like a repair, but AD-004 and `Differences from the source` limit it to 390 px (at 1280 px they name only the ficha side column). Either the user accepts it and the table gains that line, or the 1280 px layout goes back to the capture.
- Ficha at 1280 px: counted as the listed difference. Fitting the column with a margin took 70 px from it, not 4 px, so the criteria radios wrap differently. Worth telling the user.
- Menu strip at 390 px: opening an address draws it from the start, as in the captures. Moving between screens by tapping keeps the strip where the tap left it, with the current item visible and underlined. That is not the state the captures draw and was not counted.
- No page errors; at 390 px every one of the seven pages measured `scrollWidth` 390.
