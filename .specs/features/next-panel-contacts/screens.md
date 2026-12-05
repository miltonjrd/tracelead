# next-panel-contacts screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 1

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/contatos-desktop.running.png` | `captures/contatos-desktop.png` | matches | 0 rows differ |
| `captures/contatos-mobile.running.png` | `captures/contatos-mobile.png` | matches | 0 rows differ |
| `captures/venda-mobile.running.png` | `captures/venda-mobile.png` | matches | 0 rows differ |

Pictures retaken by this verifier at 1280x900 and 390x844 (1x). A pixel comparison (channel tolerance 8) found differences only in the areas of the header date and the contact times.

### `captures/contatos-desktop.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| arrangement: fixed left sidebar, centred content column to its right | same |  |
| sidebar brand: green icon and `TraceLead` | same |  |
| menu: `Contatos`, `Resultados`, `Funil`, `WhatsApp`, stacked in that order | same |  |
| menu: `Contatos` marked active (grey fill, green left bar) | same |  |
| menu: red counter `1` on `Contatos` | same |  |
| sidebar foot: divider, `loja`, `Trocar senha`, `Sair` | same |  |
| header: `Loja Teste`, date, green chip `WhatsApp conectado` on one row | same | date follows the day of the picture |
| search field with placeholder | same | truncated to `Pesquisar por n`, as in the capture |
| select `Todas as origens` | same |  |
| select `Todas as etapas` | same |  |
| search button with magnifier icon | same |  |
| `De` date field and `até` date field on the filter row | same |  |
| period shortcuts `Hoje`, `Ontem`, `7 dias`, `30 dias`, segmented, on a second row, `Hoje` highlighted | same |  |
| button `Ativar alertas` above the unanswered block | same |  |
| unanswered block: red border, title `SEM RESPOSTA` with count `1`, divider | same |  |
| unanswered row: `Bruno Nunes` bold, `espera há 1 h 10 min`, button `Não precisa responder` on the right | same |  |
| section title `CONTATOS` with count `7` | same |  |
| table: white card with columns `CONTATO`, `ORIGEM`, `ETAPA`, `DATA DE CONTATO` and an unnamed actions column | same |  |
| 7 rows in order: Bruno Nunes, Maria Souza, João Pereira, (11) 90000-0007, Ana Lima, Carlos Dias, (11) 90000-0016, separated by lines | same |  |
| contact cell: bold name over phone; phone alone in bold when there is no name | same |  |
| origin badges: `Anúncio` green, `Site` blue, `Desconhecido` grey | same |  |
| `Alterar origem` link under the badge, beside it for `Site` | same |  |
| stage select per row: `Sem etapa`, `Orçamento` for Maria Souza | same |  |
| date cell: `Hoje, às HH:MM`, with `· última: hoje, às HH:MM` except Bruno Nunes | same | times follow the time of the picture |
| row actions: filled green `Vendeu`, outlined `Não comprou` on two lines | same |  |
| section title `MARCADOS HOJE` with count `2` | same |  |
| marked row: `Rita Alves`, `Não comprou`, `Desfazer` | same |  |
| marked row: `Paulo Reis`, `Vendeu R$ 150,00` in green, `Desfazer` | same |  |
| total row after a double line: `Total do dia · 1 venda`, `R$ 150,00` | same |  |

### `captures/contatos-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: icon and `TraceLead` on the left; `loja`, `Trocar senha`, `Sair` on the right | same |  |
| menu row: `Contatos`, `Resultados`, `Funil`, `WhatsApp`, with `Contatos` underlined in green | same |  |
| red counter `1` on `Contatos` | same |  |
| header: `Loja Teste` and date on one row | same | date follows the day of the picture |
| chip `WhatsApp conectado` on its own row | same |  |
| search field `Pesquisar por nome` and select `Todas as origens` on one row | same |  |
| select `Todas as etapas` and magnifier button on one row | same |  |
| `De` and `até` date fields on one row | same |  |
| segmented shortcuts `Hoje`, `Ontem`, `7 dias`, `30 dias`, `Hoje` highlighted | same |  |
| button `Ativar alertas` | same |  |
| unanswered block: red border, `SEM RESPOSTA` `1`, divider, `Bruno Nunes espera há 1 h 10 min`, button `Não precisa responder` below | same |  |
| section title `CONTATOS` with count `7` | same |  |
| list: one card containing 7 stacked contacts separated by lines, same order | same |  |
| each contact: bold name, phone (phone alone when no name) | same |  |
| each contact: origin badge (`Anúncio`, `Site`, `Desconhecido`) with `Alterar origem` beside it | same |  |
| each contact: stage select (`Sem etapa`; `Orçamento` for Maria Souza) | same |  |
| each contact: date line | same | times follow the time of the picture |
| each contact: wide green `Vendeu` and outlined `Não comprou` side by side | same |  |
| section title `MARCADOS HOJE` with count `2` | same |  |
| marked rows: Rita Alves `Não comprou` and Paulo Reis `Vendeu R$ 150,00`, each with `Desfazer` | same |  |
| total row after a double line: `Total do dia · 1 venda`, `R$ 150,00` | same |  |

### `captures/venda-mobile.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| window of 390x844 with sticky top bar: brand, `loja`, `Trocar senha`, `Sair` | same |  |
| menu row with `Contatos` active and counter `1` | same |  |
| page behind, scrolled to the same place: `Não precisa responder`, `CONTATOS` `7`, Bruno Nunes, Maria Souza, João Pereira | same | times follow the time of the picture |
| dimmed backdrop over the page | same |  |
| centred white dialog with rounded corners | same |  |
| dialog title `Registrar venda` | same |  |
| text `Valor da venda para Bruno Nunes` | same |  |
| value field with `R$` prefix, placeholder `0,00`, focused with green ring | same |  |
| buttons `Cancelar` (outlined) and `Confirmar` (green), aligned right | same |  |
