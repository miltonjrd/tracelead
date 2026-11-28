# client-results proofs

**HEAD**: e479995
**Tree**: clean
**Shell**: /bin/sh
**Result**: 40 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run results / ✔ RES-01 AC1: /painel/resultados abre nos últimos 7 dias e marca 7 dias` | pass |
| C2 | `run results / ✔ RES-01 AC2: os atalhos 30 e 90 dias mostram 30 e 90 dias até hoje` | pass |
| C3 | `run results / ✔ RES-01 AC3: De e Até válidos mostram o período entre as datas, sem atalho marcado` | pass |
| C4 | `run results / ✔ RES-01 AC4: De depois de Até mostra 7 dias com o aviso` | pass |
| C5 | `run results / ✔ RES-01 AC5: acima de 366 dias mostra 366 dias até a data Até com o aviso` | pass |
| C6 | `run results / ✔ RES-02 AC6: o cartão Conversas mostra os contatos com primeira mensagem no período` | pass |
| C7 | `run results / ✔ RES-02 AC7: os cartões Vendas e Valor vendido mostram a quantidade e a soma do período` | pass |
| C8 | `run results / ✔ RES-02 AC8: Ticket médio e Maior venda mostram o valor dividido e a maior venda` | pass |
| C9 | `run results / ✔ RES-02 AC9: sem vendas, Ticket médio e Maior venda mostram traço` | pass |
| C10 | `run results / ✔ RES-02 AC10: Taxa de conversão mostra os Vendeu do período sobre os contatos, com uma casa dec` | pass |
| C11 | `run results / ✔ RES-02 AC11: sem conversas, Taxa de conversão mostra traço` | pass |
| C12 | `run results / ✔ RES-03 AC12: até 31 dias o gráfico traz uma barra de conversas e uma de vendas por dia` | pass |
| C13 | `run results / ✔ RES-03 AC13: acima de 31 dias o gráfico traz uma barra por semana, cortada nas pontas` | pass |
| C14 | `run results / ✔ RES-03 AC14: cada barra tem texto acessível com a data e a quantidade` | pass |
| C15 | `run results / ✔ RES-02 AC15: sem conversas nem vendas aparece a mensagem no lugar do gráfico e dos quadros` | pass |
| C16 | `run results / ✔ RES-02 AC16: contatos do período em aberto geram o aviso de marcação` | pass |
| C17 | `run results / ✔ RES-04 AC17: o quadro Por origem lista as origens com conversas ou vendas, da maior para a men` | pass |
| C18 | `run results / ✔ RES-04 AC18: o quadro Por campanha só considera contatos de anúncio e ordena por conversas` | pass |
| C19 | `run results / ✔ RES-04 AC19: o quadro Por etapa lista as etapas na ordem do funil e Sem etapa quando há` | pass |
| C20 | `run results / ✔ RES-04 AC20: loja sem etapas não mostra o quadro Por etapa` | pass |
| C21 | `run results / ✔ RES-05 AC21: a tela não mostra gasto, custo, cliques de anúncio, impressões nem retorno` | pass |
| C22 | `run results / ✔ RES-05 AC22: a tela não mostra nome, telefone nem texto de conversa` | pass |
| C23 | `run results / ✔ RES-06 AC1: o menu mostra Resultados entre Contatos e Funil e o marca na própria tela` | pass |
| C24 | `run results / ✔ RES-06 AC2: cada loja só enxerga os próprios números` | pass |
| C25 | `run results / ✔ RES-06 AC3: sem login a tela redireciona para o login` | pass |
| C26 | `run results / ✔ RES-06 AC4: o administrador é redirecionado para a página inicial dele` | pass |
| C27 | `run results / ✔ RES-06 AC5: cada tabela fica dentro de table-wrap` | pass |
| C28 | `run results / ✔ RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento` | pass |
| C29 | `run results / ✔ RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem` | pass |
| C30 | `run results / ✔ RES-07 AC3: loja com análise desligada não vê o bloco Atendimento` | pass |
| C31 | `run results / ✔ RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela` | pass |
| C32 | `run results / ✔ RES-07 AC5: o atendimento conta o mesmo período e fuso dos outros blocos` | pass |
| C33 | `run results / ✔ RES-02 edge: venda de contato de antes do período conta a venda e não a conversa` | pass |
| C34 | `run results / ✔ RES-02 edge: venda apagada fica fora de vendas e valor` | pass |
| C35 | `run results / ✔ RES-04 edge: anúncio sem campanha nem UTM vai para Anúncio (campanha não identificada)` | pass |
| C36 | `run results / ✔ RES-01 edge: atalho desconhecido ou data inválida abrem os 7 dias sem aviso` | pass |
| C37 | `run results / ✔ RES-02 edge: loja sem contatos mostra zeros e a mensagem de período vazio` | pass |
| C38 | `run results / ✔ RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta` | pass |
| Build | `npm run build` | pass |
| Build | `npm run typecheck` | pass |

## Output

`Run results` - exit 0

```
✔ RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento (13.300693ms)
✔ RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem (9.1546ms)
✔ tela: sem relatório de atendimento o bloco fica de fora (7.470545ms)
✔ RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela (7.587497ms)
✔ menu: Resultados fica entre Contatos e Funil e marca a página atual (7.726454ms)
✔ tela: o gráfico usa classes e nenhum estilo inline, que a política de segurança do app bloqueia (14.892584ms)
✔ RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta (16.800024ms)
ℹ tests 64
ℹ suites 0
ℹ pass 64
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3147.590926
```
