# Tela Resultados do painel Specification

**Approved**: 2026-11-28 - user: "Aprovo"

## Problem Statement

O cliente (dono ou atendente da loja) só vê no `/painel` a lista de contatos, o funil e a conexão do WhatsApp. Conversas, vendas, valor vendido e atendimento já são calculados, mas só aparecem no `/admin`. O cliente não tem onde ver como a loja está indo.

## Goals

- [ ] O cliente abre `/painel/resultados` e vê, para o período escolhido, conversas, vendas, valor vendido, ticket médio e taxa de conversão.
- [ ] A mesma tela mostra um gráfico no tempo e as quebras por origem, campanha e etapa do funil.
- [ ] Lojas com a análise de conversas ligada veem também o tempo de resposta do atendimento.
- [ ] A tela nunca mostra gasto, retorno dos anúncios, nome ou telefone de contato, nem texto de conversa.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Gasto, custo por conversa, cliques de anúncio, impressões e retorno dos anúncios | Usuário: conversas, vendas, conversões e dados comerciais; o gasto é do gestor |
| Baixar CSV ou PDF do relatório | Usuário: "Basta a tela por enquanto" |
| Comparação com o período anterior | Não pedido |
| Lista de contatos ou vendas na tela | O `/painel` já lista; a tela mostra só números |
| Cruzar atendimento com origem, campanha ou desfecho | Fica na tela Atendimento do admin |
| Interruptor por loja para esconder blocos | Não pedido; a tela é a mesma para toda loja |
| Alterar o relatório semanal do `/admin` | O `weeklyReport` continua como está |
| Texto ou áudio das conversas | AD-002: só no `/admin` |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Dados que o cliente vê | Conversas, vendas, conversões e dados comerciais, sem gasto | Usuário: "Conversas e vendas, conversões, dados comerciais no geral" | y |
| Formato | Só a tela, sem arquivo | Usuário: "Basta a tela por enquanto" | y |
| Significado de "conversões" | Taxa de conversão: conversas do período que viraram venda | Usuário escolheu "Taxa conversa → venda" | y |
| Quebras | Origem, campanha, etapa do funil, ticket médio e maior venda | Usuário marcou as quatro | y |
| Atendimento | Aparece só para lojas em "Só horários" ou "Conteúdo" | Usuário: "Sim, só lojas em Só horários/Conteúdo" | y |
| Período | Abre nos últimos 7 dias; atalhos 7, 30 e 90 dias e De/até | Usuário escolheu "Últimos 7 dias; atalhos 7, 30, 90 dias e De/até" | y |
| Datas de cada número | Conversas pela data da primeira mensagem; vendas pela data da marcação | Igual ao relatório semanal do `/admin`: o gestor e o cliente veem os mesmos números | n |
| Taxa de conversão | Contatos do período hoje marcados "Vendeu" ÷ contatos do período | Evita taxa acima de 100% quando a venda é de uma conversa de antes do período | n |
| Aparência do gráfico | Barras em SVG geradas no servidor, sem biblioteca; por dia até 31 dias, por semana (segunda a domingo) acima disso | A pilha é HTMX renderizado no servidor, sem framework de front-end | n |
| Limite do período | 366 dias | Evita consulta sem limite | n |
| Data inicial depois da final | Mostra os últimos 7 dias com o aviso "A data inicial vem depois da final. Mostrando os últimos 7 dias." | Mesmo comportamento da tela Atendimento do admin, com 7 dias em vez de 30 | n |
| Nome das campanhas | Mesma regra do relatório do admin: nome do Google Ads quando conhecido, senão a UTM | Reaproveita o `weeklyReport` | n |
| Loja com análise desligada | O bloco Atendimento some, sem aviso | Não há dado a mostrar e não há promessa falsa a corrigir | n |
| Endereço e atalhos na URL | `/painel/resultados?atalho=7\|30\|90` ou `?de=AAAA-MM-DD&ate=AAAA-MM-DD` | Mesmo padrão da tela Atendimento do admin | n |

**Open questions:** none - all resolved or logged above. As linhas com `n` são defaults para você corrigir ao aprovar.

---

## User Stories

### P1: Resumo, gráfico e quebras comerciais ⭐ MVP

**User Story**: Como cliente, quero ver conversas, vendas e conversão de um período para saber se a loja está vendendo.

**Why P1**: É o pedido: o cliente ver dados, gráficos e relatórios numa tela própria.

**Acceptance Criteria**:

1. WHEN o cliente abre `/painel/resultados` sem escolher período THEN the system SHALL mostrar os últimos 7 dias, de 6 dias atrás até hoje no fuso da loja, com o atalho "7 dias" marcado.
2. WHEN o cliente usa o atalho "30 dias" ou "90 dias" THEN the system SHALL mostrar os 30 ou 90 dias que terminam hoje, com o atalho usado marcado.
3. WHEN o cliente informa "De" e "Até" válidos e envia THEN the system SHALL mostrar o período entre as duas datas, inclusive, sem nenhum atalho marcado.
4. IF "De" é depois de "Até" THEN the system SHALL mostrar os últimos 7 dias com o aviso "A data inicial vem depois da final. Mostrando os últimos 7 dias."
5. IF o período pedido passa de 366 dias THEN the system SHALL mostrar os 366 dias que terminam na data "Até" com o aviso "O período máximo é de 366 dias. Mostrando os 366 dias até DD/MM/AAAA."
6. The system SHALL mostrar o cartão "Conversas" com o número de contatos cuja primeira mensagem caiu no período.
7. The system SHALL mostrar os cartões "Vendas" e "Valor vendido" com a quantidade e a soma das vendas marcadas no período.
8. The system SHALL mostrar o cartão "Ticket médio" com o valor vendido dividido pelas vendas, e o cartão "Maior venda" com a venda de maior valor do período.
9. IF o período não tem vendas THEN the system SHALL mostrar "—" em "Ticket médio" e em "Maior venda".
10. The system SHALL mostrar o cartão "Taxa de conversão" com os contatos do período hoje marcados "Vendeu" divididos pelos contatos do período, em porcentagem com uma casa decimal.
11. IF o período não tem conversas THEN the system SHALL mostrar "—" em "Taxa de conversão".
12. WHEN o período tem 31 dias ou menos THEN the system SHALL mostrar um gráfico com uma barra de conversas e uma de vendas por dia.
13. WHEN o período tem mais de 31 dias THEN the system SHALL mostrar o gráfico com uma barra de conversas e uma de vendas por semana, de segunda a domingo, cortada nas pontas pelo período.
14. The system SHALL dar a cada barra do gráfico um texto acessível com a data ou a semana e a quantidade, como "12/11: 5 conversas".
15. IF o período não tem conversas nem vendas THEN the system SHALL mostrar "Nenhuma conversa nem venda neste período." no lugar do gráfico e dos quadros de quebras, mantendo os cartões com zero.
16. IF há contatos do período ainda em aberto THEN the system SHALL mostrar "N contato(s) deste período ainda sem marcação: marque Vendeu ou Não comprou para a taxa de conversão ficar certa."
17. The system SHALL mostrar o quadro "Por origem" com uma linha para cada origem que tem conversas ou vendas no período, com conversas, vendas e valor, ordenadas por conversas, da maior para a menor.
18. The system SHALL mostrar o quadro "Por campanha" com uma linha para cada campanha de contatos de origem anúncio que tem conversas ou vendas no período, com conversas, vendas e valor, ordenadas por conversas, da maior para a menor.
19. WHERE a loja tem etapas no funil THEN the system SHALL mostrar o quadro "Por etapa do funil" com uma linha para cada etapa, na ordem do funil, com o número de contatos do período em cada uma, e uma linha "Sem etapa" quando houver contatos sem etapa.
20. WHERE a loja não tem etapas no funil THEN the system SHALL omitir o quadro "Por etapa do funil".
21. The system SHALL NOT mostrar gasto, custo, cliques de anúncio, impressões nem retorno dos anúncios em nenhum lugar da tela.
22. The system SHALL mostrar só contagens, somas e porcentagens, sem nome, telefone nem texto de conversa.

**Independent Test**: Com uma loja que tem três contatos nos últimos 7 dias e uma venda de R$ 200,00, abrir a tela e ver Conversas 3, Vendas 1, Valor vendido R$ 200,00, Taxa de conversão 33,3%, o gráfico e o quadro por origem.

---

### P1: Acesso e navegação

**User Story**: Como cliente, quero chegar à tela pelo menu do painel e ver só os dados da minha loja.

**Why P1**: Sem isso a tela não é usável nem segura.

**Acceptance Criteria**:

1. The system SHALL mostrar "Resultados" no menu do painel entre "Contatos" e "Funil", e marcá-lo como página atual na tela Resultados.
2. WHEN o cliente de uma loja abre a tela THEN the system SHALL calcular todos os números só com os dados dessa loja.
3. IF quem abre `/painel/resultados` não está logado THEN the system SHALL redirecioná-lo para `/login`.
4. IF quem abre `/painel/resultados` é um administrador THEN the system SHALL redirecioná-lo para a página inicial dele.
5. The system SHALL colocar cada tabela dentro do quadro `.table-wrap`, para ela rolar sozinha em tela estreita sem rolar a página.

**Independent Test**: Duas lojas com vendas diferentes: cada usuário vê só as suas; o admin é redirecionado.

---

### P2: Atendimento na tela do cliente

**User Story**: Como cliente, quero ver o tempo de resposta da loja para saber se estou deixando conversa sem resposta.

**Why P2**: Completa os dados comerciais, mas depende do modo de conversas da loja.

**Acceptance Criteria**:

1. WHERE a loja está em "Só horários" ou "Conteúdo" THEN the system SHALL mostrar o bloco "Atendimento" com os cartões "Conversas atendidas", "Mediana da primeira resposta", "Sem resposta" e "Conversas com follow-up" do período.
2. WHERE a loja está em "Só horários" ou "Conteúdo" THEN the system SHALL mostrar a tabela "Tempo da primeira resposta" com as cinco faixas e o número e a porcentagem de conversas em cada uma.
3. WHERE a loja está com a análise "Desligado" THEN the system SHALL omitir o bloco "Atendimento".
4. IF a loja tem a análise ligada e nenhuma conversa do período foi registrada THEN the system SHALL mostrar "Nenhuma conversa registrada neste período." no lugar dos cartões e da tabela.
5. The system SHALL contar o atendimento pelo mesmo período e fuso dos outros blocos.

6. The system SHALL contar em "Conversas atendidas" as conversas do período em que a loja mandou ao menos uma mensagem, isto é, o total de conversas menos as "Sem resposta".  <!-- added after verification: the card name alone left the count undefined -->

**Independent Test**: Loja em "Só horários" com uma conversa respondida em 3 minutos: o bloco aparece com a faixa "Até 5 min" em 1; a mesma loja em "Desligado" não mostra o bloco.

---

## Edge Cases

- IF a URL traz `atalho` desconhecido e nenhuma data THEN the system SHALL mostrar os últimos 7 dias.
- IF `de` ou `ate` não é uma data válida THEN the system SHALL mostrar os últimos 7 dias, sem aviso.
- WHEN um contato do período vem de anúncio e o clique não tem campanha nem UTM THEN the system SHALL contá-lo em "Anúncio (campanha não identificada)".
- WHEN uma venda do período é de um contato cuja primeira mensagem foi antes do período THEN the system SHALL contar a venda e o valor, e não contar a conversa.
- WHEN a venda de um contato foi apagada pelo admin THEN the system SHALL deixá-la fora de vendas e de valor.
- IF a loja nunca recebeu contato THEN the system SHALL mostrar os cartões com zero e a mensagem do critério P1-15.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| RES-01 | P1 Resumo: período (critérios 1-5) | T1, T5, T9 | Verified |
| RES-02 | P1 Resumo: cartões (critérios 6-11, 15-16) | T2, T5, T6 | Verified |
| RES-03 | P1 Resumo: gráfico (critérios 12-14) | T3, T6 | Verified |
| RES-04 | P1 Resumo: quebras (critérios 17-20) | T4, T6 | Verified |
| RES-05 | P1 Resumo: privacidade (critérios 21-22) | T6, T9 | Verified |
| RES-06 | P1 Acesso: menu e isolamento (critérios 1-5) | T6, T8, T9 | Verified |
| RES-07 | P2 Atendimento (critérios 1-5) | T7, T9 | Verified |
| RES-08 | P2 Atendimento (critério 6) | T7 | Verified |

**Coverage:** 8 total, 8 mapped to tasks, 0 unmapped

---

## Sources

- Pedido do usuário - o cliente ver dados, gráficos e relatórios em uma tela específica da plataforma.
- Respostas do usuário - conversas, vendas, conversões e dados comerciais; só a tela; taxa conversa → venda; quebras por origem, campanha, etapa e ticket; atendimento só para lojas com análise ligada; padrão de 7 dias.
- `src/services/report.ts` - regras de data, campanha e origem do relatório semanal do admin.
- `src/services/attendance.ts` - faixas de tempo de resposta.
- `PRODUCT.md` e AD-002 em `.specs/STATE.md` - privacidade: texto e áudio só no `/admin`.

---

## Success Criteria

- [ ] O cliente vê conversas, vendas, valor e taxa de conversão de qualquer período de até 366 dias em uma tela só.
- [ ] Os números de conversas e vendas batem com os do relatório semanal do admin para a mesma semana.
- [ ] Nenhuma palavra sobre gasto, custo ou retorno dos anúncios aparece na tela.
- [ ] Um cliente nunca vê dados de outra loja.
