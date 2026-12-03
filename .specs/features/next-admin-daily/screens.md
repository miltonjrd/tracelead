# Dia a dia do /admin no Next screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 1

Pictures: taken by this verifier from the production build, in 1280x800 and 390x844 windows. No console or page errors.

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/lojas-desktop.running.png` | `captures/lojas-desktop.png` | matches | 0 rows differ |
| `captures/lojas-mobile.running.png` | `captures/lojas-mobile.png` | matches | 0 rows differ |
| `captures/novo-desktop.running.png` | `captures/novo-desktop.png` | matches | 0 rows differ |
| `captures/novo-mobile.running.png` | `captures/novo-mobile.png` | matches | 0 rows differ |
| `captures/criado-desktop.running.png` | `captures/criado-desktop.png` | matches | 0 rows differ |
| `captures/criado-mobile.running.png` | `captures/criado-mobile.png` | matches | 0 rows differ |
| `captures/relatorio-desktop.running.png` | `captures/relatorio-desktop.png` | matches | 0 rows differ |
| `captures/relatorio-mobile.running.png` | `captures/relatorio-mobile.png` | matches | 0 rows differ |
| `captures/contatos-desktop.running.png` | `captures/contatos-desktop.png` | matches | 0 rows differ |
| `captures/contatos-mobile.running.png` | `captures/contatos-mobile.png` | matches | 0 rows differ |
| `captures/vendas-desktop.running.png` | `captures/vendas-desktop.png` | matches | 0 rows differ |
| `captures/vendas-mobile.running.png` | `captures/vendas-mobile.png` | matches | 0 rows differ |
| `captures/sem-resposta-desktop.running.png` | `captures/sem-resposta-desktop.png` | matches | 0 rows differ |
| `captures/sem-resposta-mobile.running.png` | `captures/sem-resposta-mobile.png` | matches | 0 rows differ |

### `captures/lojas-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: no items on this screen | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Clientes`, button `Novo cliente` on the right | same |  |
| `Desativar` button on each row, right aligned, buttons stacked edge to edge | same |  |
| list: `Loja Demo`, `Loja Vazia` as underlined links, indented | same |  |

### `captures/lojas-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| no menu strip | same |  |
| title `Clientes`, button `Novo cliente` on the right | same |  |
| `Desativar` button on each row, right aligned, buttons stacked edge to edge | same |  |
| list: `Loja Demo`, `Loja Nova`, `Loja Vazia` as underlined links, indented | same |  |

### `captures/novo-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: no items on this screen | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Novo cliente` | same |  |
| form card with border | same |  |
| label `Nome`, empty input | same |  |
| label `Fuso horário`, input `America/Sao_Paulo` | same |  |
| label `ID da conta no Google Ads (opcional)`, placeholder `123-456-7890` | same |  |
| label `WhatsApp`, select `Conectar por QR code` | same |  |
| section heading `ACESSO AO PAINEL` | same |  |
| label `Usuário de login (opcional)`, full-width input | same |  |
| help sentence about the one-time provisional password | same |  |
| buttons `Criar cliente` (green) and `Cancelar` (outline) side by side | same |  |
| arrangement: four fields in one row inside the card | same |  |

### `captures/novo-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| no menu strip | same |  |
| title `Novo cliente` | same |  |
| form card with border | same |  |
| label `Nome`, empty input | same |  |
| label `Fuso horário`, input `America/Sao_Paulo` | same |  |
| label `ID da conta no Google Ads (opcional)`, placeholder `123-456-7890` | same |  |
| label `WhatsApp`, select `Conectar por QR code` | same |  |
| section heading `ACESSO AO PAINEL` | same |  |
| label `Usuário de login (opcional)`, full-width input | same |  |
| help sentence about the one-time provisional password | same |  |
| buttons `Criar cliente` (green) and `Cancelar` (outline) side by side | same |  |
| arrangement: fields in a 2x2 grid; left inputs run under the right ones, `Fuso horário` input passes the card and window edge | same | as in the capture, which draws the same overlap and overflow (page is 398 px wide in a 390 px window) |

### `captures/criado-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: no items on this screen | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Cliente criado: Loja Nova` | same |  |
| card `SNIPPET PARA O SITE` with the script tag in a grey code box | same | client key differs (random per run) |
| card `LOGIN DO CLIENTE` | same |  |
| `Usuário` label and bold user name | same |  |
| `Senha` label and bold monospace password | same | password differs (random per run) |
| sentence `Anote agora: a senha não será mostrada de novo.` | same |  |
| button `Abrir o cliente` | same |  |

### `captures/criado-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| no menu strip | same |  |
| title `Cliente criado: Loja Nova` | same |  |
| card `SNIPPET PARA O SITE` with the script tag in a grey code box | same | client key differs (random per run) |
| card `LOGIN DO CLIENTE` | same |  |
| `Usuário` label and bold user name | same |  |
| `Senha` label and bold monospace password | same | password differs (random per run) |
| sentence `Anote agora: a senha não será mostrada de novo.` | same |  |
| button `Abrir o cliente` | same |  |

### `captures/relatorio-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: Clientes, Sem resposta with count `8`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema; `Relatório` marked (green bar, grey fill) | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Semana de 30/11/2026 a 06/12/2026` | same |  |
| `← Anterior` button, no `Próxima →` | same |  |
| line `Gasto sincronizado até <date>.` | same | 03/12/2026 (follows the day of the picture) |
| six tiles in 3x2: Gasto, Conversas, Vendas, Valor vendido, Retorno dos anúncios, Custo por conversa | same | values follow the day of the picture |
| heading `POR CAMPANHA`; table Campanha, Gasto, Cliques, Conversas, Vendas, Valor, Retorno; three campaigns | same | values follow the day of the picture |
| footnote `Retorno = valor vendido ÷ gasto. ...` | same |  |
| heading `POR ORIGEM`; table Origem, Conversas, Vendas, Valor; rows Anúncio, Indicação, Google Maps, Site, cut by the window bottom | same | Google Maps now above Indicação and counts differ (time-dependent data) |

### `captures/relatorio-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `8`, Relatório, `Atend` cut at the right edge (scrolling strip); `Relatório` underlined | same |  |
| title `Semana de 30/11/2026 a 06/12/2026` | same |  |
| `← Anterior` button, no `Próxima →` | same |  |
| line `Gasto sincronizado até <date>.` | same | 03/12/2026 (follows the day of the picture) |
| six tiles in 2x3, same order as the capture | same | values follow the day of the picture |
| heading `POR CAMPANHA`; table Campanha, Gasto, Cliques, Conversas (rest scrolls sideways), three campaigns | same | values follow the day of the picture |

### `captures/contatos-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: Clientes, Sem resposta with count `8`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema; `Contatos` marked (green bar, grey fill) | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Contatos` | same |  |
| segmented filter `Sem origem` (selected), `Todos (60 dias)` | same |  |
| table headers Contato, Chegou, Rastreio, Status, Origem | same |  |
| rows: bold name, grey phone, long name wrapping the phone | same |  |
| date and time stacked | same | times follow the day of the picture |
| `—` in Rastreio; status Aberto, Não comprou, Vendeu | same |  |
| per row: select `Desconhecido`, `Salvar`, red outline `Ignorar contato` below | same |  |

### `captures/contatos-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `8`, Relatório, `Atend` cut at the right edge (scrolling strip); no item underlined in the visible part | same |  |
| title `Contatos` | same |  |
| segmented filter `Sem origem` (selected), `Todos (60 dias)` | same |  |
| table headers Contato, Chegou, Rastreio, `STAT` cut (table scrolls sideways) | same |  |
| rows: bold name, grey phone below | same |  |
| date and time stacked | same | times follow the day of the picture |
| `—` in Rastreio; status cut at the table edge | same |  |

### `captures/vendas-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: Clientes, Sem resposta with count `8`, Relatório, Atendimento, Conversas, Leituras, Contatos, Vendas, Exportações, Sistema; `Vendas` marked (green bar, grey fill) | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Vendas (60 dias)` | same |  |
| one card per sale: bold name; Fábio Nunes, Ana Souza first | same |  |
| fields Valor, Data, Hora, Telefone do contato with same values | same | dates and times follow the day of the picture |
| buttons `Salvar` (green) and `Excluir` (red outline) | same |  |
| arrangement: four fields in one row | same |  |
| exported sale: `Venda já exportada`, amber chip `Enviada ao Ads em <date time>`, warning sentence about the conversion adjustment | same | date follows the day of the picture |
| next card `Venda de hoje`, cut by the window bottom | same |  |

### `captures/vendas-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `8`, Relatório, `Atend` cut at the right edge (scrolling strip); no item underlined in the visible part | same |  |
| title `Vendas (60 dias)` | same |  |
| one card per sale: bold name; Fábio Nunes, Ana Souza first | same |  |
| fields Valor, Data, Hora, Telefone do contato with same values | same | dates and times follow the day of the picture |
| buttons `Salvar` (green) and `Excluir` (red outline) | same |  |
| arrangement: fields in 2x2; Valor input runs under Data, Telefone input passes the card and window edge | same | as in the capture, which draws the same overlap and overflow (page is 398 px wide in a 390 px window) |
| exported sale: `Venda já exportada`, amber chip `Enviada ao Ads em <date time>`, warning sentence about the conversion adjustment | same | date follows the day of the picture |

### `captures/sem-resposta-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| sidebar: logo and `TraceLead`, white column with right border | same |  |
| menu: Clientes, Sem resposta `8` marked | same |  |
| sidebar footer: divider, `admin`, `Trocar senha` (two lines), `Sair` | same |  |
| title `Sem resposta` | same |  |
| card with red border; heading `LOJA DEMO`, grey chip `8` | same |  |
| pink alert `WhatsApp desconectado: a lista pode estar desatualizada.` | same |  |
| eight rows with dividers: bold name and grey `espera há ...`, same order and times | same |  |
| heading `LOJAS SEM ALERTA` | same |  |
| bullet: `Loja Vazia` link, `análise de conversas em “Desligado”` | same |  |

### `captures/sem-resposta-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| header: logo, `TraceLead`, `admin`, `Trocar senha`, `Sair` | same |  |
| menu strip: Clientes, Sem resposta `8` underlined | same |  |
| title `Sem resposta` | same |  |
| card with red border; heading `LOJA DEMO`, grey chip `8` | same |  |
| pink alert `WhatsApp desconectado: a lista pode estar desatualizada.` | same |  |
| eight rows with dividers: bold name and grey `espera há ...`, same order and times | same |  |
| heading `LOJAS SEM ALERTA` | same |  |
| bullets: `Loja Nova` and `Loja Vazia` links, each `análise de conversas em “Desligado”` | same |  |

## Note outside the verdict

At 390 px, `novo` and `vendas` have overlapping inputs and a field past the right edge of the window. The binding captures draw the same, and the spec keeps the current look, so the rows are `same`. It is a layout defect inherited from the current screens, for the user to decide.
