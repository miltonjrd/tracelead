# Resultados, Funil e WhatsApp no Next Specification

**Approved**: 2026-12-02 - user: "Aprovada"

## Problem Statement

A etapa 1 levou Contatos para o Next (AD-003). Resultados e Funil seguem no Fastify, e `/painel/whatsapp` é do Next com o corpo sem estilo. A etapa 2 termina o painel da loja no Next e fecha três pendências de Contatos.

## Goals

- [ ] As quatro telas do `/painel` são servidas pelo Next com o visual de hoje, e as versões do Fastify são removidas.
- [ ] A loja troca o período de Resultados e organiza o Funil sem recarregar a página.
- [ ] Resultados reabre no último período escolhido.
- [ ] Contatos grava a origem "Site", atualiza no lugar pelo aviso e não confirma venda que não gravou.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Reordenar etapas arrastando | Oferecido e não escolhido |
| Resultados que se atualiza sozinha | Oferecido e não escolhido |
| Números, quadros ou campos novos | A etapa migra o que existe |
| Redesenho ou tema escuro | Usuário: visual igual ao atual |
| `/admin`, `/login`, `/senha`, `/logout` | Continuam no Fastify |
| Alertas, jobs, webhook e rastreamento | Continuam no Fastify |
| Publicar na VPS | Pede o aval do usuário para essa ação |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Telas da etapa | Resultados, Funil e corpo do WhatsApp | Usuário: "Resultados, Funil e WhatsApp (Recomendado)" | y |
| Visual | Igual ao atual, pelas capturas desta pasta | Usuário: "Igual ao atual (Recomendado)" | y |
| Interação no Funil | Tudo sem recarregar, com a confirmação do navegador ao excluir | Usuário: "Tudo sem recarregar (Recomendado)" | y |
| Interação em Resultados | Troca de período sem recarregar e período lembrado | Usuário marcou as duas | y |
| O que é lembrado | Atalho relativo a hoje; datas fixas | Usuário: "Atalho relativo e datas (Recomendado)" | y |
| Falha ao trocar período | Repete sem mostrar nada | Usuário: "Tenta novamente sem feedback" | y |
| Pendências de Contatos | Origem "Site", aviso sem recarregar e segunda venda | Usuário marcou as três | y |
| Segunda venda | Recusa com aviso, sem "Desfazer" | Usuário: "Recusa com aviso (Recomendado)" | y |
| Intervalo da repetição | 5 segundos, sem limite de tentativas, até conseguir, escolher outro período ou sair da tela | Rápido o bastante para quem espera o número, sem martelar o servidor | n |
| Voltar do navegador | Continua andando entre os períodos vistos | Hoje cada período é um endereço no histórico | n |
| Período com aviso | Data invertida ou acima de 366 dias não é guardada | O menu não deve reabrir com um aviso de erro | n |
| Onde o período é guardado | Cookie por loja, como os filtros de Contatos | Mesmo mecanismo da etapa 1 | n |
| Mensagem da segunda venda | Aparece no aviso da tela, não na linha | Um contato vendido noutro dia não está em Marcados, e a mensagem na linha se perderia | n |
| Origem atual "Anúncio" na janela | Mostrada selecionada e desabilitada | Corrige a causa (a janela abria já em "Site") sem texto novo | n |
| Endereço de um período mostrado com aviso | Leva o período mostrado, não o pedido: `atalho=7` na data invertida, as datas já cortadas no limite | O critério pede `atalho` ou `de` e `ate` desse período | n |
| Falha ao tocar no aviso de novos | Aviso permanece para tocar de novo, sem mensagem | A consulta de novos já falha em silêncio | n |
| Onde aparece o texto de rede no Funil | Como a mensagem de validação: junto do formulário em "Adicionar" e no modelo, junto da etapa nas ações dela | A spec dá o texto e não o lugar | n |
| Mensagem de etapa que sumiu da lista relida | Aparece acima do formulário "Nova etapa" | A linha da etapa não existe mais para carregá-la | n |
| Próxima leitura do WhatsApp com o worker caído | A tela consulta sozinha só com a conexão em andamento, como hoje; parada, o aviso aparece na próxima ação ou ao reabrir | O critério dos 2 segundos é só da conexão em andamento | n |
| Falha numa ação do Funil | Texto de rede que Contatos já usa | Sem texto novo | n |
| "Alertas de Contatos" nas três telas | O que o layout de Contatos dá fora da lista: contador, som, notificação e o pedido de toque para liberar o som; sem o bloco "Sem resposta" | As capturas destas telas não têm o bloco | n |
| Cor da recusa de venda no aviso | Estilo de erro que o painel já usa (`flash-erro`), no lugar do verde de confirmação | Uma recusa em verde seria lida como venda registrada | n |

**Open questions:** none - as linhas `n` são defaults para o usuário corrigir na aprovação.

Dimensões: validação (nome de etapa, período, valor guardado), falhas, repetição e concorrência, acesso e transições (venda repetida) têm critérios. Ciclo de vida: o período guardado segue a validade do cookie de filtros. Observabilidade: falha de gravação vai ao log só com loja e identificador, como na etapa 1. Limite de requisições: N/A, são consultas da própria loja logada. Dependência externa: só o worker do WhatsApp, coberto.

---

## User Stories

### P1: Resultados no Next ⭐ MVP

**User Story**: Como loja, quero ver Resultados como hoje e trocar o período sem a página recarregar.

**Why P1**: É a primeira das telas que faltam migrar.

**Acceptance Criteria**:

1. WHEN uma loja que registra conversas abre `/painel/resultados` com dados no período numa janela de 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/resultados-desktop.png`
2. WHEN a mesma loja abre a tela numa janela de 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/resultados-mobile.png`
3. The Next SHALL obter o período, os números, o gráfico, as quebras, o atendimento e as esperas acima do prazo pelas funções de `src/services`, sem repetir essas regras no código do Next
4. The tela Resultados SHALL cumprir no Next os critérios de `.specs/features/client-results/spec.md`: período, cartões, gráfico, quebras, atendimento, avisos, estados vazios e privacidade
5. WHEN a loja usa Hoje, Ontem, 7 dias, 30 dias, 90 dias ou "Ver" THEN o Next SHALL atualizar cartões, gráfico, quadros, atendimento, datas e atalho marcado sem recarregar a página
6. WHEN o novo período é mostrado THEN o Next SHALL pôr no endereço `atalho` ou `de` e `ate` desse período
7. WHEN a loja usa o voltar ou o avançar do navegador entre períodos THEN o Next SHALL mostrar o período do endereço
8. IF a leitura do novo período falha por rede ou erro do servidor THEN o Next SHALL manter números, atalho marcado e endereço anteriores, sem mensagem, e SHALL repetir a leitura a cada 5 segundos até conseguir
9. WHEN a loja escolhe outro período enquanto uma leitura está pendente ou falhando THEN o Next SHALL abandonar a anterior e mostrar só o último escolhido
10. IF a sessão não vale mais na leitura de um período THEN o Next SHALL mandar para `/login`

**Independent Test**: Abrir a tela, trocar de período com a rede ligada e desligada e conferir números e endereço.

---

### P1: Período lembrado ⭐ MVP

**User Story**: Como loja, quero voltar a Resultados e encontrar o período que escolhi.

**Why P1**: Pedido do usuário.

**Acceptance Criteria**:

1. WHEN a loja vê um período sem aviso de data invertida ou de limite THEN o Next SHALL guardá-lo num cookie do navegador, um por loja: o atalho quando foi usado um atalho, as datas quando foi usado "Ver"
2. WHEN a loja abre `/painel/resultados` sem parâmetros e o navegador guardou um atalho THEN o Next SHALL aplicar esse atalho contado a partir de hoje no fuso da loja e SHALL pô-lo no endereço
3. WHEN a loja abre `/painel/resultados` sem parâmetros e o navegador guardou datas THEN o Next SHALL mostrar as mesmas datas e SHALL pô-las no endereço
4. WHEN o endereço traz período THEN o Next SHALL usar o do endereço e ignorar o guardado
5. IF o valor guardado é inválido ou o navegador bloqueia cookies THEN o Next SHALL mostrar os últimos 7 dias, sem erro
6. WHEN outra loja entra no mesmo navegador THEN o Next SHALL NOT aplicar o período guardado pela primeira

**Independent Test**: Escolher 30 dias, ir a Contatos, voltar pelo menu; repetir com datas.

---

### P1: Funil sem recarregar ⭐ MVP

**User Story**: Como loja, quero organizar as etapas sem a página recarregar a cada toque.

**Why P1**: Cada ação de hoje recarrega a tela inteira.

**Acceptance Criteria**:

1. WHEN uma loja com etapas abre `/painel/funil` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-desktop.png`
2. WHEN a mesma loja abre a tela a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-mobile.png`
3. WHILE a loja não tem etapas, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-vazio-desktop.png`
4. WHILE a loja não tem etapas, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/funil-vazio-mobile.png`
5. WHEN a loja usa "Adicionar" com um nome válido THEN o Next SHALL criar a etapa no fim da lista, esvaziar o campo e mostrar “Etapa “<nome>” criada.” sem recarregar
6. WHEN a loja usa "Salvar" numa etapa THEN o Next SHALL renomeá-la e mostrar “Etapa renomeada.” sem recarregar
7. WHEN a loja usa a seta para cima ou para baixo THEN o Next SHALL trocar a etapa com a vizinha sem recarregar
8. WHEN a loja usa "Excluir" THEN o Next SHALL pedir a confirmação do navegador com o texto da tela de hoje, com a contagem de contatos quando houver
9. WHEN a loja confirma a exclusão THEN o Next SHALL excluir a etapa e mostrar “Etapa excluída.”, com “N contatos ficaram sem etapa.” (ou “1 contato ficou sem etapa.”) quando houver
10. IF a loja cancela a confirmação THEN o Next SHALL NOT excluir a etapa
11. WHEN a loja usa "Usar modelo sugerido" THEN o Next SHALL criar as etapas do modelo e mostrar “Modelo criado. Renomeie, reordene ou exclua as etapas como quiser.”
12. WHEN a loja usa o número de contatos de uma etapa THEN o Next SHALL abrir Contatos filtrado por essa etapa
13. WHILE a loja tem 20 etapas o Next SHALL manter o campo "Nova etapa" e "Adicionar" desabilitados
14. IF o nome é vazio, passa de 40 letras ou repete outra etapa THEN o Next SHALL mostrar a mensagem que o serviço dá hoje, junto do formulário ou da etapa, mantendo o texto digitado e sem gravar
15. WHEN uma ação termina THEN o Next SHALL manter o texto digitado e não salvo nos campos das outras etapas
16. WHILE uma ação do funil está em andamento o Next SHALL manter desabilitados os controles de ação do funil
17. IF uma ação falha por rede ou erro do servidor THEN o Next SHALL manter a lista como está e mostrar “Não deu para salvar. Confira a conexão e toque de novo.”
18. IF a etapa da ação não existe mais ou é de outra loja THEN o sistema SHALL recusar com “Etapa não encontrada.” sem alterar dados, e o Next SHALL reler a lista
19. IF dois pedidos simultâneos criam etapa com o mesmo nome THEN o sistema SHALL criar uma só
20. WHEN uma ação termina THEN o Next SHALL reler as etapas e as contagens do servidor

**Independent Test**: Criar, renomear, mover e excluir etapas em sequência sem F5, em uma e em duas abas.

---

### P1: Tela de WhatsApp com o visual de hoje ⭐ MVP

**User Story**: Como loja, quero conectar o WhatsApp numa tela igual à de antes.

**Why P1**: Desde a etapa 1 a rota é do Next com o corpo sem estilo; não dá para publicar assim.

**Acceptance Criteria**:

1. WHILE o WhatsApp está conectado, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-conectado-desktop.png`
2. WHILE o WhatsApp está conectado, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-conectado-mobile.png`
3. WHILE o WhatsApp está desconectado, numa janela de 1280 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-desconectado-desktop.png`
4. WHILE o WhatsApp está desconectado, numa janela de 390 px, o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-desconectado-mobile.png`
5. WHEN a loja usa "Conectar WhatsApp" e o QR chega, numa janela de 1280 px, THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-qr-desktop.png`
6. WHEN o QR chega numa janela de 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-store/captures/whatsapp-qr-mobile.png`
7. The Next SHALL mostrar os estados conectando, reconectando, QR expirado, desconectado por logout, aberto em outro lugar, Cloud API, aviso "Confira a conexão" e limite de sessões com os textos, selos e botões que `src/views/whatsapp.ts` usa hoje
8. IF o worker não responde THEN o Next SHALL mostrar “Não foi possível consultar o WhatsApp. Tente de novo em instantes.” como aviso de erro no mesmo cartão
9. WHILE a conexão está em andamento o Next SHALL atualizar o estado a cada 2 segundos sem recarregar a página
10. WHEN a loja usa "Desconectar" THEN o Next SHALL desconectar só depois da confirmação “Desconectar o WhatsApp? Novos contatos deixam de chegar.”
11. WHILE um pedido de conectar ou desconectar está em andamento o Next SHALL manter o botão desabilitado

**Independent Test**: Percorrer desconectado, QR, conectado e desconectar, nas duas larguras.

---

### P1: Pendências de Contatos ⭐ MVP

**User Story**: Como loja, quero que Contatos grave o que escolhi e não afirme o que não gravou.

**Why P1**: São os pontos abertos da etapa 1 que o usuário escolheu.

**Acceptance Criteria**:

1. WHEN a loja abre "Alterar origem" de um contato "Anúncio" sem clique rastreado THEN o Next SHALL mostrar "Anúncio" selecionado e não escolhível
2. WHEN a loja escolhe "Site" nessa janela THEN o Next SHALL gravar a origem "Site" e mostrar “Origem atualizada.”
3. WHEN a loja toca em “N novos contatos” THEN o Next SHALL mostrar a página 1 com os filtros atuais, incluindo os contatos novos, atualizar o endereço e tirar o aviso, sem recarregar a página
4. IF a leitura pedida pelo aviso falha THEN o Next SHALL manter a lista e o aviso como estão
5. IF a loja confirma "Vendeu" de um contato já vendido THEN o sistema SHALL manter só a venda gravada e recusar com “Esse contato já foi marcado como vendido.”
6. WHEN essa recusa chega THEN o Next SHALL fechar a janela de venda, mostrar a mensagem no aviso da tela sem "Desfazer" e reler a lista e Marcados

**Independent Test**: Alterar origem para Site; chegar um contato e tocar no aviso; vender o mesmo contato em duas abas.

---

### P1: Acesso, menu e troca das rotas ⭐ MVP

**User Story**: Como responsável pelo produto, quero o painel da loja inteiro no Next, sem brecha nem rota duplicada.

**Why P1**: Sem isso a troca não é segura.

**Acceptance Criteria**:

1. IF `/painel/resultados`, `/painel/funil` ou `/painel/whatsapp` é pedido sem sessão válida de loja THEN o Next SHALL redirecionar como já faz em `/painel` (login, admin ou senha) sem enviar dados da loja
2. IF um pedido a `/painel/api/` chega sem sessão válida de loja THEN o Next SHALL responder 401 em JSON com `Cache-Control: no-store`
3. IF um pedido de gravação chega com `Origin` de outro host, sem `Origin` ou sem corpo JSON THEN o Next SHALL recusá-lo com 403 sem chamar nenhum serviço
4. The Next SHALL identificar a loja somente pela sessão
5. The Next SHALL servir as três telas com a CSP atual, nonce novo por resposta, sem `unsafe-inline` nem `unsafe-eval`, e o navegador SHALL registrar zero violações
6. The Next SHALL mostrar nas três telas o menu, o contador e os alertas de Contatos, com o item da tela atual marcado
7. WHEN o Caddy recebe `/painel/resultados` ou `/painel/funil` THEN o Caddy SHALL encaminhar ao Next, e `/painel/sem-resposta` SHALL continuar no Fastify
8. WHEN a troca de uma tela é feita THEN o Fastify SHALL responder 404 às rotas antigas dela, páginas e ações, incluindo `/painel/whatsapp/estado`, `conectar` e `desconectar`
9. The sistema SHALL manter a suíte, o `typecheck` e o `build` sem falha

**Independent Test**: Percorrer as três telas sem sessão, como admin e como loja, e pedir as rotas antigas ao Fastify.

---

## Edge Cases

- IF o worker cai com a tela de WhatsApp aberta THEN o Next SHALL mostrar o aviso de consulta indisponível na próxima leitura
- IF a sessão expira com o Funil aberto THEN o Next SHALL mandar para `/login` na próxima ação

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NPS-01 | P1: Resultados no Next | Execute | Implemented |
| NPS-02 | P1: Período lembrado | Execute | Implemented |
| NPS-03 | P1: Funil sem recarregar | Execute | Implemented |
| NPS-04 | P1: Tela de WhatsApp com o visual de hoje | Execute | Implemented |
| NPS-05 | P1: Pendências de Contatos | Execute | Implemented |
| NPS-06 | P1: Acesso, menu e troca das rotas | Execute | Implemented |

**Coverage:** 6 total, 6 mapped to tasks, 0 unmapped

---

## Differences from the source

Nenhuma: as telas são as das capturas.

## Sources

- ![resultados-desktop](captures/resultados-desktop.png) - binding - Resultados com dados e atendimento, a 1280 px
- ![resultados-mobile](captures/resultados-mobile.png) - binding - Resultados com dados e atendimento, a 390 px
- ![funil-desktop](captures/funil-desktop.png) - binding - Funil com três etapas, a 1280 px
- ![funil-mobile](captures/funil-mobile.png) - binding - Funil com três etapas, a 390 px
- ![funil-vazio-desktop](captures/funil-vazio-desktop.png) - binding - Funil sem etapas, a 1280 px
- ![funil-vazio-mobile](captures/funil-vazio-mobile.png) - binding - Funil sem etapas, a 390 px
- ![whatsapp-conectado-desktop](captures/whatsapp-conectado-desktop.png) - binding - WhatsApp conectado, a 1280 px
- ![whatsapp-conectado-mobile](captures/whatsapp-conectado-mobile.png) - binding - WhatsApp conectado, a 390 px
- ![whatsapp-desconectado-desktop](captures/whatsapp-desconectado-desktop.png) - binding - WhatsApp desconectado, a 1280 px
- ![whatsapp-desconectado-mobile](captures/whatsapp-desconectado-mobile.png) - binding - WhatsApp desconectado, a 390 px
- ![whatsapp-qr-desktop](captures/whatsapp-qr-desktop.png) - binding - WhatsApp aguardando o QR, a 1280 px
- ![whatsapp-qr-mobile](captures/whatsapp-qr-mobile.png) - binding - WhatsApp aguardando o QR, a 390 px
- As capturas são das telas atuais do Fastify, com dados de exemplo; nomes, números e datas não são requisitos
- `.specs/features/client-results/spec.md` - comportamento de Resultados
- `.specs/features/next-panel-contacts/spec.md` - acesso, menu, alertas e Contatos
- `src/views/funnel.ts`, `src/views/whatsapp.ts` - textos e estados de hoje

---

## Success Criteria

- [ ] Uma loja de teste percorre as quatro telas no Next sem diferença visível das capturas
- [ ] Nenhuma ação do Funil ou troca de período recarrega a página
- [ ] O Fastify não responde mais a nenhuma tela do painel da loja
