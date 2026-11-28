# Alerta de lead sem resposta Specification

**Approved**: 2026-11-28 - user: "aprovo"

## Problem Statement

A loja só descobre que deixou um lead esperando quando olha o WhatsApp, e o único "sem resposta" do TraceLead é o do relatório, 24 h depois. A loja precisa ser avisada enquanto ainda dá para responder, e o gestor precisa ver quais lojas estão deixando lead esperando. O "resumo diário" pedido junto é a tela Resultados, que já existe e ganha o que falta.

## Goals

- [ ] Com o TraceLead aberto, a loja vê, ouve e recebe no Windows o aviso de um lead que passou do prazo, em até 60 segundos depois do prazo.
- [ ] O gestor vê no `/admin` as esperas acima do prazo de todas as lojas.
- [ ] A tela Resultados mostra o dia de hoje ou de ontem num toque, com os "não comprou" e as esperas acima do prazo.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Aviso com o TraceLead fechado (Web Push) | Usuário: "Só com ele aberto" |
| E-mail, Telegram ou mensagem pelo WhatsApp | Usuário escolheu o alerta dentro da plataforma |
| Resumo novo, com tela ou notificação própria | É a tela Resultados |
| Tela Resultados para o gestor | Usuário: o gestor continua sem a tela |
| Som e notificação no `/admin` | Usuário: "Só visual" |
| Alerta para lojas em "Desligado" | Usuário: "Sem alerta nelas" |
| Alerta para lojas no modo Cloud API | O modo `cloud` não registra quando a loja responde |
| Alerta para conversas que não são contatos do painel | Usuário: "só leads" |
| Repetir o som ou a notificação da mesma espera | Usuário: "Uma vez por espera" |
| Responder o lead pelo TraceLead | O TraceLead só recebe mensagens |

---

## Assumptions & Open Questions

**Definições usadas nos critérios.** *Loja com alerta*: loja ativa, no modo Baileys, com a análise em "Só horários" ou "Conteúdo". *Lead*: contato da lista do painel. *Espera*: começa na primeira mensagem do lead que não teve mensagem da loja depois dela, e acaba na próxima mensagem da loja. *Minutos úteis*: minutos dentro do horário comercial da loja, no fuso dela. *Prazo*: os minutos úteis configurados para a loja. *Espera estourada*: espera que já somou o prazo.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Quem recebe | Loja (visual, som e notificação) e gestor (só visual) | Usuário: "Loja e gestor"; "Só visual" | y |
| Canal | Dentro da plataforma, com som e notificação do Windows, só com o TraceLead aberto | Usuário: "Alerta dentro da plataforma, com notificação e som. Também pedir para mostrar notificações no windows"; "Só com ele aberto" | y |
| Prazo | 30 minutos úteis, ajustável por loja pelo gestor | Usuário: "30 min úteis, ajustável"; "Prazo: gestor; som: loja" | y |
| O que conta | Qualquer espera de lead em aberto, no primeiro contato ou no meio da conversa | Usuário: "Qualquer espera, só leads" | y |
| Dispensa | "Não precisa responder" vale até o lead mandar outra mensagem | Usuário: "Botão de dispensar" | y |
| Validade na lista | 7 dias | Usuário: "7 dias" | y |
| Lugar na loja | Bloco no topo de Contatos e contador no menu | Usuário: "No topo de Contatos" | y |
| Resumo diário | Resultados ganha "Hoje", "Ontem", "Não comprou" e "Esperas acima do prazo" | Usuário: "Completar o que falta" | y |
| De onde contam os 7 dias | Da última mensagem do lead | Mesma conta da lista do painel | n |
| Limites do prazo | Número inteiro de 5 a 480 minutos | Abaixo de 5 vira ruído; acima de 8 h não é alerta | n |
| Frequência de atualização | A página consulta o servidor a cada 30 segundos | Folga para cumprir os 60 segundos; o navegador pode atrasar abas em segundo plano | n |
| Texto da notificação | Uma espera: título "Lead sem resposta" e corpo "<nome ou telefone> espera há <tempo>". Várias de uma vez: "<N> leads sem resposta". Nunca texto de conversa | AD-002; o nome já aparece no painel | n |
| Esperas já estouradas ao abrir | Avisam juntas, uma única vez, se este navegador ainda não as avisou | Quem abre o painel de manhã precisa saber; um som por lead seria ruído | n |
| WhatsApp desconectado | O bloco avisa que a lista pode estar desatualizada, e não há som nem notificação | Sem conexão, a resposta da loja não chega e o alerta seria falso | n |
| Confirmação ao dispensar | Sem confirmação e sem desfazer | Um toque; o lead volta se escrever de novo | n |
| Quem dispensa | Só a loja; o gestor apenas vê | "Só visual" | n |
| Mudança de prazo ou horário | Vale na hora, inclusive para o histórico de Resultados | Não guarda versões da configuração | n |
| "Não comprou" em Resultados | Contatos hoje marcados "Não comprou" com a marcação no período | Vendas também contam pela data da marcação | n |
| "Esperas acima do prazo" | Esperas de leads que estouraram no período, mesmo respondidas depois; dispensadas ficam de fora; espera de um contato já marcado quando o prazo venceu não conta | Mede o atendimento, não a fila de agora | n |
| Período padrão de Resultados | Continua nos últimos 7 dias | Não pedido | n |

Dimensões: validação (prazo), falha parcial (consulta que falha, WhatsApp desconectado), duplicidade (várias abas, dispensa repetida), acesso (isolamento por loja e admin), concorrência (resposta ou mensagem nova durante a dispensa), ciclo de vida (7 dias, "Limpar" e "Ignorar") e transições (resposta, marcação, reabertura) têm critérios. Limite de requisições, dependência externa e métricas novas: N/A, não há serviço externo e a consulta é de usuário logado.

**Open questions:** none - all resolved or logged above. As linhas com `n` são defaults para você corrigir ao aprovar.

---

## User Stories

### P1: Lista de esperas estouradas na loja ⭐ MVP

**User Story**: Como atendente, quero ver quais leads passaram do prazo para responder quem está esperando.

**Why P1**: É a base do alerta; som e notificação apontam para esta lista.

**Acceptance Criteria**:

1. WHILE um lead em aberto de uma loja com alerta tem uma espera estourada, the system SHALL mostrá-lo no bloco "Sem resposta", acima da lista de Contatos, com o nome (ou o telefone, sem nome) e há quanto tempo espera, contado do começo da espera em tempo corrido.
2. WHILE a espera soma menos minutos úteis que o prazo, the system SHALL deixar o lead fora do bloco.
3. The system SHALL somar ao prazo só os minutos úteis, de modo que, com prazo de 30 e fechamento às 18:00, uma mensagem às 17:50 estoure aos 20 minutos úteis do dia aberto seguinte.
4. WHEN o lead manda mais mensagens antes de a loja responder THEN the system SHALL manter o começo da espera na primeira delas.
5. WHEN a loja manda uma mensagem ao lead THEN the system SHALL tirá-lo do bloco na atualização seguinte.
6. WHEN o lead é marcado "Vendeu" ou "Não comprou" THEN the system SHALL tirá-lo do bloco.
7. WHEN um contato é reaberto com a espera ainda sem resposta e estourada THEN the system SHALL mostrá-lo de novo no bloco.
8. WHEN passam 7 dias da última mensagem do lead THEN the system SHALL tirá-lo do bloco.
9. IF a conversa do número foi limpa ou ignorada THEN the system SHALL deixar o lead fora do bloco.
10. IF a loja não é uma loja com alerta THEN the system SHALL omitir o bloco, o contador e os controles de alerta.
11. The system SHALL ordenar o bloco da espera mais antiga para a mais nova.
12. WHILE não há espera estourada, the system SHALL omitir o bloco e o contador.
13. WHILE há esperas estouradas, the system SHALL mostrar a quantidade delas no item "Contatos" do menu em todas as páginas do `/painel`.
14. WHILE uma página do `/painel` está aberta, the system SHALL atualizar o bloco e o contador a cada 30 segundos, sem recarregar a página nem apagar o que está sendo digitado.
15. IF a consulta de atualização falha THEN the system SHALL manter o último bloco e contador e tentar de novo no ciclo seguinte.
16. IF a sessão do usuário expirou na hora da consulta THEN the system SHALL levar a página para `/login`.
17. WHILE o WhatsApp da loja não está conectado, the system SHALL mostrar na lista de Contatos o aviso "WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada."
18. The system SHALL calcular o bloco só com os dados da loja do usuário logado.
19. The system SHALL NOT mostrar texto nem áudio de conversa no bloco, no contador ou na notificação.

**Independent Test**: Loja em "Só horários", prazo 30, com um lead que escreveu há 40 minutos úteis e outro há 10: o bloco mostra só o primeiro; depois da resposta da loja, ele sai.

---

### P1: Som e notificação do Windows ⭐ MVP

**User Story**: Como atendente, quero ouvir e receber a notificação no Windows para perceber o lead mesmo com o TraceLead minimizado.

**Why P1**: É o pedido: "com notificação e som".

**Acceptance Criteria**:

1. WHILE este navegador não ativou os alertas, the system SHALL mostrar o botão "Ativar alertas" na página de Contatos de uma loja com alerta, sem tocar som nem notificar.
2. WHEN a pessoa usa "Ativar alertas" THEN the system SHALL pedir ao navegador a permissão de notificações, ligar o som e a notificação neste navegador e tocar o som uma vez.
3. IF a permissão de notificações é negada ou o navegador não tem notificações THEN the system SHALL manter o som ligado e mostrar "Notificações bloqueadas neste navegador. Libere nas permissões do site para receber no Windows."
4. WHEN a pessoa liga ou desliga "Som" ou "Notificação no Windows" THEN the system SHALL aplicar a escolha só neste navegador e mantê-la depois de recarregar.
5. WHEN uma espera estoura com uma página do `/painel` aberta, mesmo minimizada ou em segundo plano, THEN the system SHALL tocar o som, se ligado, e mostrar a notificação, se ligada e permitida.
6. The system SHALL avisar cada espera uma única vez por navegador, inclusive depois de recarregar ou trocar de página.
7. WHILE há várias abas do `/painel` abertas no mesmo navegador, the system SHALL tocar um só som e mostrar uma só notificação por aviso.
8. WHEN o lead começa uma nova espera depois de uma resposta da loja e ela estoura THEN the system SHALL avisar de novo.
9. WHEN uma única espera nova é avisada THEN the system SHALL mostrar a notificação com o título "Lead sem resposta" e o corpo "<nome ou telefone> espera há <tempo>".
10. WHEN duas ou mais esperas novas aparecem na mesma atualização THEN the system SHALL tocar o som uma vez e mostrar uma notificação "<N> leads sem resposta".
11. WHEN a pessoa clica na notificação THEN the system SHALL trazer o TraceLead para a frente na página de Contatos.
12. IF o navegador bloqueia o som até haver um toque na página THEN the system SHALL mostrar "Toque na tela para liberar o som dos alertas."
13. WHILE o WhatsApp da loja não está conectado, the system SHALL NOT tocar som nem mostrar notificação.

**Independent Test**: Ativar os alertas no Chrome do Windows, minimizar a janela e deixar uma espera estourar: toca um som e aparece uma notificação; recarregar não avisa de novo.

---

### P1: Dispensar uma espera ⭐ MVP

**User Story**: Como atendente, quero tirar da lista quem não precisa de resposta para a lista mostrar só pendência de verdade.

**Why P1**: Sem isso, um "ok, obrigado" fica 7 dias na lista.

**Acceptance Criteria**:

1. WHEN a loja usa "Não precisa responder" num lead do bloco THEN the system SHALL tirar o lead do bloco e atualizar o contador, sem mudar o status, o funil, as vendas nem as exportações do contato.
2. WHEN um lead dispensado manda outra mensagem THEN the system SHALL começar uma nova espera nessa mensagem.
3. IF a dispensa é de uma espera que já acabou, ou o lead mandou uma mensagem que a tela ainda não mostrava, THEN the system SHALL dispensar só até a mensagem que a tela mostrava.
4. IF a dispensa é repetida THEN the system SHALL responder sem erro e manter uma única dispensa.
5. IF o contato é de outra loja ou não existe THEN the system SHALL responder 404 sem gravar nada.

**Independent Test**: Dispensar um lead, ver que sai do bloco; mandar outra mensagem dele e, passado o prazo, ver que volta.

---

### P1: Prazo e visão do gestor ⭐ MVP

**User Story**: Como gestor, quero definir o prazo de cada loja e ver quem está deixando lead esperando para cobrar a loja.

**Why P1**: O usuário escolheu que o gestor também recebe o alerta e define o prazo.

**Acceptance Criteria**:

1. The system SHALL usar o prazo de 30 minutos úteis em toda loja que não teve o prazo alterado.
2. WHEN o gestor salva um prazo inteiro de 5 a 480 em Sistema THEN the system SHALL aplicá-lo à loja na atualização seguinte.
3. IF o prazo informado não é um inteiro de 5 a 480 THEN the system SHALL recusar com "O prazo do alerta vai de 5 a 480 minutos." sem salvar nada do formulário.
4. WHILE a loja está em "Desligado", the system SHALL mostrar em Sistema "Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”."
5. WHILE a loja está no modo Cloud API, the system SHALL mostrar em Sistema "Sem alerta de lead sem resposta no modo Cloud API."
6. The system SHALL oferecer ao gestor uma página "Sem resposta" com as esperas estouradas de todas as lojas com alerta, agrupadas por loja, com nome ou telefone do lead e tempo de espera, pelas mesmas regras de entrada e saída do bloco da loja.
7. The system SHALL listar nessa página as lojas ativas sem alerta e o motivo de cada uma.
8. WHILE há esperas estouradas, the system SHALL mostrar em todas as páginas do `/admin` com menu um acesso à página "Sem resposta" com o total, atualizado a cada 30 segundos.
9. WHILE não há espera estourada, the system SHALL mostrar na página "Sem resposta" o texto "Nenhum lead sem resposta acima do prazo."
10. WHILE o WhatsApp de uma loja com esperas na página não está conectado, the system SHALL avisar junto do nome dela que a lista pode estar desatualizada.
11. The system SHALL NOT tocar som, pedir permissão de notificação nem notificar no `/admin`.
12. IF quem abre a página do gestor ou a consulta dela não é administrador THEN the system SHALL negar o acesso do mesmo modo que as demais páginas do `/admin`.

**Independent Test**: Duas lojas com uma espera estourada cada: o `/admin` mostra total 2 e as duas na página, sem som.

---

### P2: Resumo do dia na tela Resultados

**User Story**: Como cliente, quero ver o dia de hoje ou de ontem num toque para fechar o dia sabendo o que aconteceu.

**Why P2**: A tela já responde quase tudo; o alerta funciona sem isto.

**Acceptance Criteria**:

1. WHEN o cliente usa "Hoje" THEN the system SHALL mostrar o dia atual no fuso da loja, com o atalho marcado.
2. WHEN o cliente usa "Ontem" THEN the system SHALL mostrar o dia anterior no fuso da loja, com o atalho marcado.
3. The system SHALL mostrar o cartão "Não comprou" com o número de contatos hoje marcados "Não comprou" cuja marcação caiu no período.
4. WHERE a loja é uma loja com alerta, the system SHALL mostrar no bloco Atendimento o cartão "Esperas acima do prazo" com o número de esperas de leads que estouraram o prazo no período, mesmo respondidas depois.
5. WHEN uma espera foi dispensada THEN the system SHALL deixá-la fora de "Esperas acima do prazo".
6. WHEN o contato já estava marcado "Vendeu" ou "Não comprou" no momento em que o prazo venceria THEN the system SHALL deixar a espera fora de "Esperas acima do prazo".
7. IF a conversa foi limpa e a espera não teve resposta registrada THEN the system SHALL deixá-la fora de "Esperas acima do prazo".
8. IF o período não tem conversa nova mas tem espera estourada THEN the system SHALL mostrar os cartões do bloco Atendimento no lugar de "Nenhuma conversa registrada neste período."

**Independent Test**: Loja com uma espera estourada ontem e um "Não comprou" marcado ontem: "Ontem" mostra 1 nos dois cartões.

---

## Edge Cases

- IF a loja tem os sete dias fechados THEN the system SHALL considerar que nenhuma espera estoura.
- WHEN o lead escreve fora do horário comercial THEN the system SHALL começar a somar o prazo na próxima abertura.
- IF um contato não tem nenhuma conversa registrada THEN the system SHALL deixá-lo fora do bloco.
- IF a primeira mensagem registrada da conversa é do lead e a loja nunca respondeu THEN the system SHALL começar a espera nela.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| ALRT-01 | P1 Lista na loja: entrada e saída (critérios 1-12, 18-19) | T1, T3, T6, T13 | Implementing |
| ALRT-02 | P1 Lista na loja: contador e atualização (critérios 13-17) | T6, T7 | Implementing |
| ALRT-03 | P1 Som e notificação (critérios 1-13) | T8, T9, T13 | Implementing |
| ALRT-04 | P1 Dispensar (critérios 1-5) | T2, T4, T6 | Implementing |
| ALRT-05 | P1 Prazo e gestor (critérios 1-12) | T2, T5, T10 | Implementing |
| ALRT-06 | P2 Resumo em Resultados (critérios 1-8) | T11, T12 | Implementing |

**Coverage:** 6 total, 6 mapped to tasks, 0 unmapped

---

## Sources

- Pedido do usuário - "preciso implementar alerta de lead sem resposta e resumo diário".
- Respostas do usuário - registradas em `context.md`.
- `.specs/features/client-results/spec.md` - regras da tela Resultados que esta entrega amplia (atalhos e cartões).
- `src/services/attendance.ts`, `src/services/panel.ts`, `src/lib/businessHours.ts` - registro de quem falou, lista do painel e horário comercial.
- `PRODUCT.md` e AD-002 em `.specs/STATE.md` - texto e áudio só no `/admin`.

---

## Success Criteria

- [ ] Um lead que passa do prazo aparece, soa e notifica na loja em até 60 segundos com o TraceLead aberto.
- [ ] Nenhuma espera é avisada duas vezes no mesmo navegador.
- [ ] O gestor vê as esperas de todas as lojas numa página.
- [ ] A loja vê o dia de hoje ou de ontem num toque.
