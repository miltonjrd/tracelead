# unanswered-lead-alert proofs

**HEAD**: fa76530
**Tree**: clean
**Shell**: /bin/sh
**Result**: 63 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✔ ALRT C1: o bloco mostra o lead em aberto com espera estourada, com nome ou telefone e o tempo cor` | pass |
| C2 | `run unit / ✔ ALRT C2: com menos minutos úteis que o prazo o lead fica fora` | pass |
| C3 | `run unit / ✔ ALRT C3: com prazo 30 e fechamento às 18:00, mensagem às 17:50 estoura aos 20 minutos do dia aber` | pass |
| C4 | `run unit / ✔ ALRT C4: mensagens seguidas do lead mantêm o começo da espera na primeira` | pass |
| C5 | `run unit / ✔ ALRT C5: a resposta da loja tira o lead do bloco` | pass |
| C6 | `run unit / ✔ ALRT C6: marcar Vendeu ou Não comprou tira o lead do bloco` | pass |
| C7 | `run unit / ✔ ALRT C7: reabrir um contato com espera estourada sem resposta o traz de volta` | pass |
| C8 | `run unit / ✔ ALRT C8: 7 dias depois da última mensagem do lead ele sai` | pass |
| C9 | `run unit / ✔ ALRT C9: número limpo ou ignorado fica fora` | pass |
| C10 | `run unit / ✔ ALRT C10: loja Desligado, Cloud API ou inativa não tem bloco, contador nem controles` | pass |
| C11 | `run unit / ✔ ALRT C11: o bloco vai da espera mais antiga para a mais nova` | pass |
| C12 | `run unit / ✔ ALRT C12: sem espera estourada não há bloco nem contador` | pass |
| C13 | `run unit / ✔ ALRT C13: o item Contatos mostra a quantidade em todas as páginas do painel` | pass |
| C14 | `run unit / ✔ ALRT C14: a página consulta a cada 30 s e troca bloco e contador sem recarregar nem tocar nos cam` | pass |
| C15 | `run unit / ✔ ALRT C15: consulta que falha mantém bloco e contador e a seguinte volta a tentar` | pass |
| C16 | `run unit / ✔ ALRT C16: sessão expirada leva a página para /login` | pass |
| C17 | `run unit / ✔ ALRT C17: WhatsApp não conectado mostra o aviso de lista desatualizada` | pass |
| C18 | `run unit / ✔ ALRT C18: cada loja vê só as próprias esperas` | pass |
| C19 | `run unit / ✔ ALRT C19: bloco e consulta não trazem texto nem áudio de conversa` | pass |
| C20 | `run unit / ✔ ALRT C20: sem ativação há o botão Ativar alertas e nada toca nem notifica` | pass |
| C21 | `run unit / ✔ ALRT C21: Ativar alertas pede a permissão, liga som e notificação e toca uma vez` | pass |
| C22 | `run unit / ✔ ALRT C22: permissão negada ou ausente mantém o som e mostra o texto de notificações bloqueadas` | pass |
| C23 | `run unit / ✔ ALRT C23: Som e Notificação no Windows valem só neste navegador e sobrevivem a recarregar` | pass |
| C24 | `run unit / ✔ ALRT C24: espera nova estourada toca o som ligado e mostra a notificação ligada e permitida, tamb` | pass |
| C25 | `run unit / ✔ ALRT C25: cada espera avisa uma vez por navegador, mesmo depois de recarregar` | pass |
| C26 | `run unit / ✔ ALRT C26: duas abas dão um só som e uma só notificação` | pass |
| C27 | `run unit / ✔ ALRT C27: nova espera depois de uma resposta avisa de novo` | pass |
| C28 | `run unit / ✔ ALRT C28: uma espera nova usa o título "Lead sem resposta" e o corpo "<nome ou telefone> espera h` | pass |
| C29 | `run unit / ✔ ALRT C29: duas ou mais esperas novas tocam uma vez e mostram "<N> leads sem resposta"` | pass |
| C30 | `run unit / ✔ ALRT C30: clicar na notificação foca ou abre o TraceLead em Contatos` | pass |
| C31 | `run unit / ✔ ALRT C31: som bloqueado mostra "Toque na tela para liberar o som dos alertas." até o toque` | pass |
| C32 | `run unit / ✔ ALRT C32: com o WhatsApp não conectado não há som nem notificação, e a espera avisa depois de rec` | pass |
| C33 | `run unit / ✔ ALRT C33: Não precisa responder tira o lead e atualiza o contador sem mudar status, funil, vendas` | pass |
| C34 | `run unit / ✔ ALRT C34: mensagem nova de um dispensado começa uma espera nova nela` | pass |
| C35 | `run unit / ✔ ALRT C35: a dispensa vale só até a mensagem que a tela mostrava` | pass |
| C36 | `run unit / ✔ ALRT C36: dispensa repetida não dá erro e grava uma linha` | pass |
| C37 | `run unit / ✔ ALRT C37: contato de outra loja ou inexistente responde 404 sem gravar` | pass |
| C38 | `run unit / ✔ ALRT C38: o prazo é 30 para toda loja não alterada` | pass |
| C39 | `run unit / ✔ ALRT C39: prazo inteiro de 5 a 480 salvo vale na consulta seguinte` | pass |
| C40 | `run unit / ✔ ALRT C40: prazo fora da faixa ou não inteiro é recusado com "O prazo do alerta vai de 5 a 480 min` | pass |
| C41 | `run unit / ✔ ALRT C41: loja Desligado mostra em Sistema que não há alerta e como ligar` | pass |
| C42 | `run unit / ✔ ALRT C42: loja Cloud API mostra em Sistema que não há alerta nesse modo` | pass |
| C43 | `run unit / ✔ ALRT C43: a página Sem resposta agrupa por loja as esperas pelas regras do bloco da loja` | pass |
| C44 | `run unit / ✔ ALRT C44: a página lista as lojas ativas sem alerta e o motivo` | pass |
| C45 | `run unit / ✔ ALRT C45: as páginas do admin com menu têm o acesso com o total, atualizado a cada 30 s` | pass |
| C46 | `run unit / ✔ ALRT C46: sem espera a página mostra "Nenhum lead sem resposta acima do prazo."` | pass |
| C47 | `run unit / ✔ ALRT C47: loja com WhatsApp desconectado leva o aviso junto do nome` | pass |
| C48 | `run unit / ✔ ALRT C48: no admin não há som, pedido de permissão nem notificação` | pass |
| C49 | `run unit / ✔ ALRT C49: quem não é admin não acessa a página nem a consulta` | pass |
| C50 | `run unit / ✔ ALRT C50: Hoje mostra o dia atual no fuso da loja com o atalho marcado` | pass |
| C51 | `run unit / ✔ ALRT C51: Ontem mostra o dia anterior com o atalho marcado` | pass |
| C52 | `run unit / ✔ ALRT C52: o cartão Não comprou conta os contatos hoje Não comprou marcados no período` | pass |
| C53 | `run unit / ✔ ALRT C53: Esperas acima do prazo conta as que estouraram no período, mesmo respondidas depois, só` | pass |
| C54 | `run unit / ✔ ALRT C54: espera dispensada não conta` | pass |
| C55 | `run unit / ✔ ALRT C55: contato já marcado quando o prazo venceria não conta` | pass |
| C56 | `run unit / ✔ ALRT C56: conversa limpa com espera sem resposta não conta` | pass |
| C57 | `run unit / ✔ ALRT C57: período sem conversa nova mas com espera estourada mostra os cartões de Atendimento` | pass |
| C58 | `run unit / ✔ ALRT C58: com os sete dias fechados nenhuma espera estoura` | pass |
| C59 | `run unit / ✔ ALRT C59: mensagem fora do horário começa a somar na abertura seguinte` | pass |
| C60 | `run unit / ✔ ALRT C60: contato sem conversa registrada fica fora` | pass |
| C61 | `run unit / ✔ ALRT C61: conversa sem nenhuma resposta começa a espera na primeira mensagem do lead` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |

## Output

`Run unit` - exit 0

```
✔ RES-07 AC1: loja com análise ligada vê os quatro cartões do atendimento (13.395084ms)
✔ RES-07 AC2: loja com análise ligada vê as cinco faixas com número e porcentagem (11.293985ms)
✔ tela: sem relatório de atendimento o bloco fica de fora (18.810967ms)
✔ RES-07 AC4: sem conversa registrada aparece a mensagem no lugar dos cartões e da tabela (10.012889ms)
✔ menu: Resultados fica entre Contatos e Funil e marca a página atual (5.381005ms)
✔ tela: o gráfico usa classes e nenhum estilo inline, que a política de segurança do app bloqueia (22.116283ms)
✔ RES-08 AC6: Conversas atendidas conta as conversas respondidas, sem as sem resposta (22.445929ms)
ℹ tests 137
ℹ suites 0
ℹ pass 137
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10450.408126
```
