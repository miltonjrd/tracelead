# Painel de contatos no Next.js Specification

**Approved**: 2026-12-01 - user: "depois que terminar, pode executar as tasks, em subagents. Não pergunte nada, pois vou estar fora do PC. Só execute e deixe na spec suas assumptions"

## Problem Statement

O spike (`.specs/features/nextjs-spike`) provou que o Next convive com o banco, o login, o worker do WhatsApp, o Caddy e a CSP. A migração do painel da loja começa agora, pela tela que a loja mais usa: a lista de contatos, com o menu, o visual e os alertas de lead sem resposta. A etapa troca a tela de HTML com HTMX por Next e traz a interatividade que o HTMX não dá com facilidade: a lista avisa de contatos novos sem recarregar e os filtros não se perdem.

## Goals

- [ ] `/painel` é servido pelo Next, com o visual de hoje, e a versão do Fastify dessa tela é removida.
- [ ] A loja marca "Vendeu", "Não comprou", etapa e origem sem recarregar a página, e nenhuma ação dupla grava duas vendas.
- [ ] A loja vê "N novos contatos" em até 15 s depois de o contato chegar, sem a lista se mexer sob a mão dela.
- [ ] Os filtros da lista sobrevivem a F5 e a uma ida a Resultados e volta pelo menu.
- [ ] Os alertas de lead sem resposta (contador, bloco, som, notificação) funcionam nas telas do Next e nas do Fastify, e quem já ativou os alertas não precisa ativar de novo.
- [ ] O Next tem imagem de produção própria e o Compose de produção sobe os dois serviços, prontos para publicar.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| ------- | ------ |
| Resultados e Funil do `/painel` | Usuário: primeira etapa é "Contatos, menu, visual e alertas"; entram na etapa 2 e continuam no Fastify |
| `/admin`, `/login`, `/senha` e `/logout` | Continuam no Fastify; o Next só reconhece a sessão |
| Redesenho ou tema escuro | Usuário: visual "igual ao atual" |
| Filtros novos além de busca, origem, etapa e período | A etapa traz o que existe, mais a memória dos filtros |
| Troca do polling por SSE ou WebSocket | Uma consulta a cada 15 s resolve e não muda a arquitetura |
| Aviso com o TraceLead fechado (Web Push) | Continua fora, como na spec do alerta |
| Separar o worker em processo sem telas | Pede uma decisão nova sobre o AD-001 |
| Corpo da tela de WhatsApp | Só ganha o menu; o visual da tela em si entra com as demais telas |
| Publicar na VPS | Pede o aval do usuário para essa ação; a etapa entrega só o que está pronto para publicar |
| Mover jobs, `/webhook`, `t.js` e a coleta de rastreamento | Continuam no Fastify |

---

## Assumptions & Open Questions

**Definições usadas nos critérios.** *Next*: o app `web/` em build de produção. *Worker*: o processo Fastify, que mantém as sessões do WhatsApp, os jobs e as demais telas. *Lista*: a tabela "Contatos" do `/painel`. *Marcados*: a lista "Marcados hoje" (ou "Marcados", com período). *Filtros*: busca, origem, etapa, De, até e "Por página". *Contato novo*: contato em aberto, que casa com os filtros da tela, cujo primeiro contato é posterior ao instante em que a lista foi lida e que não está na lista da tela. *Loja com alerta*: a loja para a qual `hasAlert` é verdadeiro.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Telas da etapa 1 | Contatos, menu, visual e alertas; Resultados e Funil seguem no Fastify | Usuário: "Contatos, menu, visual e alertas (Recomendado)" | y |
| Visual | Igual ao atual, conferido pelas capturas desta pasta | Usuário: "Igual ao atual (Recomendado)" | y |
| Interatividade nova | Lista que se atualiza sozinha; Vendeu e Não comprou sem recarregar; filtros que não se desfazem | Usuário marcou as duas primeiras e escreveu: "Filtros não se desfazem, mesmo com carregamento completo da tela" | y |
| Troca no ar | Tela a tela pelo Caddy; a versão do Fastify sai no mesmo commit que o Next assume a rota | Usuário: "Tela a tela pelo Caddy (Recomendado)" | y |
| Alcance dos filtros | Ficam no endereço e o navegador lembra o último filtro, de modo que voltar a Contatos pelo menu o reabre | Usuário: "Também ao voltar pelo menu (Recomendado)" | y |
| Contato novo na tela | Aviso "N novos contatos" no topo; a lista que a pessoa lê não se mexe | Usuário: "Aviso 'N novos contatos' (Recomendado)" | y |
| Intervalo da consulta de contatos novos | 15 segundos, pausada com a aba oculta e refeita ao voltar | A lista de alertas já consulta a cada 30 s; 15 s mantém o aviso útil sem peso no banco | n |
| Onde o navegador lembra os filtros | Um cookie por loja, gravado pelo navegador e lido pelo servidor | Evita coluna nova no banco, não deixa a lista piscar sem filtro ao voltar pelo menu e não mistura lojas no mesmo navegador | n |
| Arquitetura da lista | Página de navegador que busca e grava por rotas JSON em `/painel/api/`, com a primeira leitura já no HTML | Usuário: "Página de navegador com API JSON" | y |
| Página da lista | Não é lembrada; voltar pelo menu abre a página 1 | A página muda a cada contato marcado | n |
| Ação só muda a tela depois de gravada | Sem atualização otimista: o contato só sai da lista depois que o servidor confirma | Venda é dado que vai ao Google Ads; a tela não pode mostrar o que não gravou | n |
| Rota do contador e do aviso de lead sem resposta | `GET /painel/sem-resposta` e `POST /painel/sem-resposta/:id/dispensar` continuam no Fastify; ganham só campos e resposta JSON a mais, sem tirar nada do contrato de hoje | As telas do Fastify ainda dependem delas; o Next precisa da lista de leads em dados e não em HTML | n |
| Marcar duas vezes | A segunda marcação não registra outra venda | Hoje `markSold` não confere o estado do contato; com o botão duplo ou duas abas isso gravaria duas vendas | n |
| Texto "Sai da lista em N dias" | Mantida a regra da tela de hoje: o aviso aparece só nos últimos 2 dias da janela, então N é 1 ou 2 (ou "Sai da lista hoje"); "em 3 dias" da tarefa T3 é só exemplo de formato | O pedido é a tela igual à de hoje, e mudar a regra mudaria o HTML do Fastify | n |
| Dados extras no `PanelDto` | Além dos campos do design, o DTO traz `tituloMarcados`, `periodoRotulo`, `atalhos`, `totalMarcados.valor` e aceita `hasContacts` opcional para `semContatoAinda` | A tela do Next não repete texto nem regra; só acrescenta campos | n |
| Consulta de contatos novos sem `desde` válido | Ausente, vazio, não numérico ou não positivo responde `{ novos: 0 }` | Contar desde o zero anunciaria a lista inteira como nova. Usuário: "Nao anuncie a lista toda como nova." | y |
| Falha inesperada numa ação | A API responde 500 com “Não foi possível salvar. Tente de novo.”; ação desconhecida leva 404 | A spec pede a mensagem junto do contato e não dá o texto | n |
| Execução sem o usuário | Decisões que a spec e o design não fecham são tomadas pelo agente e registradas nesta tabela, com o motivo, no mesmo commit da tarefa | Usuário: "Não pergunte nada, pois vou estar fora do PC. Só execute e deixe na spec suas assumptions" | y |
| Testes do spike diante do menu | Os testes da tela de WhatsApp (`screen.test.ts` C18 e C19) conferem o botão só dentro do corpo da tela, e os do navegador (`browser.test.ts`) abrem a tela pelo proxy do harness, com o `app.css` do Fastify | O menu traz o botão "Sair" e o estilo vem do Fastify; as afirmações do spike seguem as mesmas, sobre o corpo da tela | n |
| Marcar o item ativo do menu | Componente de navegador (`web/app/painel/nav.tsx`) que lê o caminho; um layout não vê o caminho | A `Where` da T13 só cita o layout; o arquivo a mais é o que a marcação do item exige | n |
| Ícone do menu | `/static/icon.svg` sem o hash da versão | `web/lib/assets.ts` só devolve o hash do `app.css`; o ícone quase não muda | n |
| Filtros guardados e etapa excluída | `decodeFilters` aceita a lista de etapas da loja e descarta a etapa que não existe mais; a data só é validada pelo formato, como `parsePanelQuery` faz | O proxy lê as etapas da loja para aplicar NPC-03 AC6 | n |
| `/painel?` sem nada depois | Tratado como `/painel` sem parâmetro | O Next entrega o endereço sem o `?` vazio | n |
| Aviso de worker sem resposta | O texto aparece num chip amarelo, no lugar do chip de conexão | O critério dá o texto e o lugar, não o estilo | n |
| Imagens das telas antes dos alertas | `contatos-*.running.png` tiradas na T20 ainda não têm "Ativar alertas", o bloco "Sem resposta" nem o contador, que chegam nas T26 a T28; o passeio final as refaz | A captura mostra a tela completa e a T20 vem antes dos alertas | n |
| Ação sem resposta utilizável (rede ou servidor fora) | “Não deu para salvar. Confira a conexão e toque de novo.”, o texto da tela de hoje, junto do contato | A spec pede a mensagem junto do contato e não dá o texto para a falha de rede | n |
| "Próxima leitura" com o worker fora do ar | É a próxima leitura da página (F5, filtro, paginação ou menu); as releituras da lista depois de uma ação não consultam o WhatsApp | A API da lista não traz o estado da conexão, e o design não pede que traga | n |
| Releitura que chega com a janela de venda ou de origem aberta | Fica guardada e é aplicada quando a janela fecha | NPC-04 AC4 proíbe trocar as linhas, e NPC-02 AC14 pede a releitura ao fim da ação | n |
| Tocar no aviso de contatos novos | Carrega a página 1 com os filtros atuais, como um clique na paginação | A primeira leitura já vem no HTML, e o endereço continua dizendo o que está na tela | n |
| Dispensa de lead que não grava | “Não deu para salvar. Confira a conexão e toque de novo.” no topo do bloco "Sem resposta"; o lead e o contador ficam como estavam | A tela de hoje diz isso no aviso; a spec não trata a falha da dispensa | n |
| Bloco "Sem resposta" antes da primeira consulta | Vai no HTML com os leads lidos no servidor, sem o aviso de lista desatualizada, que depende da primeira consulta (feita ao abrir) | A tela de hoje já abre com o bloco; o layout não consulta o worker | n |
| Instalar como app | O layout do Next mantém o `manifest.webmanifest` e registra o `/sw.js` em toda tela, como as telas do Fastify | O toque na notificação depende do service worker, e o `/painel` de hoje é instalável | n |
| Marcar sem JavaScript | Sai junto com a tela do Fastify: os formulários da lista que voltavam por 303 não têm equivalente no Next, cujas ações pedem JavaScript. Os testes de sessão que usavam `GET /painel` passam a usar `/painel/funil`, e os de texto e estrutura da lista passam a conferir os serviços e a tela do Next | O design remove as rotas e manda trocar os testes que dependiam daquele HTML | n |
| Como separar as dependências do Next | `web/package.json` com lockfile próprio, sem workspaces: `next`, `react` e `react-dom` (e os `@types` deles) saem da raiz. `qrcode`, `drizzle-orm` e `better-sqlite3` ficam só na raiz, porque `web/` os resolve de lá e há uma cópia de cada. `playwright` segue como dependência de desenvolvimento da raiz. Depois de clonar: `npm install` e `npm run web:install`. Os dois testes que renderizam componentes carregam o React do pacote `web` | Com workspaces, `npm ci --omit=dev` na raiz instalaria o Next; pôr o Next em `devDependencies` poria dependência de desenvolvimento na imagem dele (NPC-08 AC2) | n |
| `INTERNAL_API_TOKEN` ausente | O Compose inteiro recusa qualquer comando (`up`, `ps`, `build`), não só o Next. O token precisa estar no `.env` antes de publicar | A exigência `${VAR:?}` é avaliada ao ler o arquivo; é o jeito do próprio Compose, já usado para `TRACK_DOMAIN` | n |
| Variáveis do serviço `web` | Lê o mesmo `.env` do worker; o Compose fixa `PORT`, `INTERNAL_PORT` e `INTERNAL_API_URL` | Os dois usam o mesmo `loadConfig`; fixar as portas impede que um `.env` desalinhe os serviços | n |

**Open questions:** none - todas resolvidas na tabela acima; as linhas `n` são defaults para o usuário corrigir na aprovação.

Dimensões: validação (valor da venda, origem, etapa, filtros inválidos) tem critérios. Falha de ação, do worker e da consulta de contatos novos têm critérios. Repetição e concorrência: marcação dupla e ação sobre contato de outra loja têm critérios. Acesso: sessão, origem da ação e CSP têm critérios. Ciclo de vida: "Sai da lista em N dias" e "Marcados hoje" são reproduzidos pelos mesmos serviços. Observabilidade: falha de ação vai ao log só com loja e contato. Limite de requisições: N/A, as consultas são da própria loja logada e a cada 15 e 30 s.

---

## User Stories

### P1: Lista de contatos no Next ⭐ MVP

**User Story**: Como loja, quero ver meus contatos na tela de hoje, só que servida pelo Next, para não perceber a troca.

**Why P1**: É a tela da migração; sem ela as outras histórias não têm onde acontecer.

**Acceptance Criteria**:

1. WHEN uma loja com alerta e WhatsApp conectado abre `/painel` numa janela de 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-contacts/captures/contatos-desktop.png`
2. WHEN uma loja com alerta e WhatsApp conectado abre `/painel` numa janela de 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-panel-contacts/captures/contatos-mobile.png`
3. The Next SHALL obter a lista, os totais, a busca, os filtros, a paginação, as etapas e o "Sai da lista" pelas funções de `src/services`, sem repetir essas regras no código do Next
4. WHEN a loja usa a busca, a origem, a etapa, um atalho de período (Hoje, Ontem, 7 dias, 30 dias) ou De e até THEN o Next SHALL listar só os contatos que casam e SHALL pôr os filtros no endereço
5. IF o endereço traz origem desconhecida, data inválida ou página fora do intervalo THEN o Next SHALL aplicar a mesma regra que `listPanel` aplica hoje, sem erro
6. WHEN a loja usa os botões de primeira, anterior, próxima e última página ou muda "Por página" THEN o Next SHALL mostrar essa página com os filtros mantidos
7. WHILE não há contato em aberto, a loja não usou filtro e o WhatsApp está conectado THEN o Next SHALL mostrar “Tudo marcado. Novos contatos do WhatsApp aparecem aqui.”
8. WHILE a loja de WhatsApp Baileys está desconectada e não há contato em aberto THEN o Next SHALL mostrar “Conecte o WhatsApp para começar. Os contatos só chegam depois da conexão.”
9. WHILE a loja nunca recebeu contato THEN o Next SHALL mostrar “Nenhum contato ainda. Quando alguém clicar no anúncio e chamar no WhatsApp, ele aparece aqui. Marcar Vendeu ou Não comprou é o que devolve as vendas ao Google Ads.”
10. WHILE o filtro não casa com nenhum contato em aberto THEN o Next SHALL mostrar “Nenhum contato encontrado” com os critérios usados, e “O resultado está em “Marcados”” quando a lista de marcados tem o contato
11. WHILE o WhatsApp da loja está desconectado e não está conectando THEN o Next SHALL mostrar “WhatsApp desconectado. Conecte para receber novos contatos”
12. IF o worker não responde em 3 segundos ou responde com erro THEN o Next SHALL mostrar a lista normalmente e “Não foi possível consultar o WhatsApp. Tente de novo em instantes.” no lugar do chip, sem afirmar que o WhatsApp está desconectado

**Independent Test**: Abrir `/painel` com um banco populado, nas duas larguras, e comparar com as capturas.

---

### P1: Marcar contatos sem recarregar ⭐ MVP

**User Story**: Como loja, quero marcar Vendeu ou Não comprou no meio do atendimento sem a página recarregar.

**Why P1**: É o gesto central do produto: o que ele grava vira conversão no Google Ads.

**Acceptance Criteria**:

1. WHEN a loja usa "Vendeu" de um contato THEN o Next SHALL abrir a janela de `.specs/features/next-panel-contacts/captures/venda-mobile.png`
2. WHEN a loja confirma um valor válido THEN o Next SHALL registrar a venda, tirar o contato da lista e mostrá-lo em Marcados como “Vendeu” com o valor, atualizar o total e as contagens e mostrar “Venda de R$ 150,00 registrada.” com o valor digitado e o botão "Desfazer", sem recarregar a página
3. IF o valor está vazio ou inválido THEN o Next SHALL manter a janela aberta com “Digite o valor da venda, por exemplo 150 ou 1.250,90.” e SHALL NOT registrar venda
4. WHEN a loja usa "Não comprou" THEN o Next SHALL mover o contato para Marcados como “Não comprou” e mostrar “Contato marcado como não comprou.” com "Desfazer", sem recarregar a página
5. WHEN a loja usa "Desfazer", no aviso ou na linha de Marcados THEN o Next SHALL devolver o contato à lista e mostrar “Contato voltou para "Contatos".”
6. IF a venda do contato já foi enviada ao Google Ads THEN "Desfazer" SHALL manter o contato marcado e mostrar “Essa venda já foi enviada ao Google Ads. Peça a correção ao gestor.”
7. WHEN a loja escolhe uma etapa na lista ou "Sem etapa" THEN o Next SHALL gravar a etapa sem recarregar a página
8. WHEN a loja usa "Alterar origem" de um contato sem clique rastreado e escolhe uma origem THEN o Next SHALL gravar a origem e mostrar “Origem atualizada.” sem recarregar a página
9. WHILE uma ação de um contato está em andamento THEN o Next SHALL manter desabilitados os controles desse contato
10. IF a ação falha (erro do servidor ou rede) THEN o Next SHALL manter o contato onde está, mostrar a mensagem de erro junto dele e SHALL NOT mostrá-lo como marcado
11. WHEN o mesmo contato recebe uma segunda marcação de venda THEN o sistema SHALL manter uma única venda e a tela SHALL mostrar o estado atual do contato
12. IF a ação chega com o identificador de um contato de outra loja THEN o sistema SHALL recusá-la sem alterar nenhum dado
13. IF um pedido de gravação chega com `Origin` de outro host, sem `Origin` ou sem corpo JSON THEN o Next SHALL recusá-lo com 403 sem chamar nenhum serviço
14. WHEN uma ação termina THEN o Next SHALL reler a lista e Marcados do servidor
15. IF uma ação falha THEN o sistema SHALL registrar no log só a loja e o contato, sem nome, telefone ou valor

**Independent Test**: Marcar um contato de cada jeito, desfazer, e repetir a venda com dois cliques.

---

### P1: Filtros que não se desfazem ⭐ MVP

**User Story**: Como loja, quero que a busca e os filtros fiquem como deixei, para não refazê-los a cada vez.

**Why P1**: Pedido do usuário; hoje qualquer carregamento completo volta à lista sem filtro.

**Acceptance Criteria**:

1. WHEN a loja muda busca, origem, etapa, De, até ou "Por página" THEN o Next SHALL guardar os filtros num cookie do navegador, um por loja
2. WHEN a loja recarrega a página com filtros no endereço THEN o Next SHALL mostrar os mesmos filtros e o mesmo resultado
3. WHEN a loja abre Contatos pelo menu, sem filtros no endereço, e o navegador guardou filtros dela THEN o Next SHALL mostrar a lista com esses filtros e SHALL pô-los no endereço
4. WHEN a loja usa "Limpar" THEN o Next SHALL mostrar a lista sem filtros e SHALL esquecer os filtros guardados
5. WHEN outra loja entra no mesmo navegador THEN o Next SHALL NOT aplicar os filtros guardados pela primeira
6. IF um filtro guardado não vale mais (etapa excluída, por exemplo) THEN o Next SHALL ignorar só esse filtro e aplicar os outros
7. WHEN a loja abre Contatos pelo menu THEN o Next SHALL mostrar a página 1

**Independent Test**: Filtrar por origem, ir a Resultados pelo menu, voltar e ver o filtro.

---

### P1: Lista que avisa de contatos novos ⭐ MVP

**User Story**: Como loja, quero saber que chegou contato novo sem apertar F5 e sem a lista se mexer enquanto eu leio.

**Why P1**: A loja marca no meio do atendimento; um contato que pula de lugar vira marcação errada.

**Acceptance Criteria**:

1. WHILE a lista está aberta e a aba visível THEN o Next SHALL consultar os contatos novos a cada 15 segundos
2. WHEN existe contato novo THEN o Next SHALL mostrar no topo da lista “1 novo contato” ou “N novos contatos” e SHALL NOT mudar as linhas já na tela
3. WHEN a loja toca no aviso THEN o Next SHALL mostrar a página 1 com os filtros atuais, incluindo os contatos novos, e SHALL tirar o aviso
4. WHILE a janela "Registrar venda" ou "Alterar origem" está aberta THEN o Next SHALL NOT trocar as linhas da lista
5. IF a consulta falha THEN o Next SHALL manter a tela como está, sem mensagem, e repetir a consulta em 15 segundos
6. WHILE a aba está oculta THEN o Next SHALL NOT consultar; WHEN a aba volta a ficar visível THEN o Next SHALL consultar de imediato
7. The sistema SHALL contar os contatos novos por uma função de `src/services` que aplica as mesmas regras de filtro de `listPanel`
8. The sistema SHALL responder à consulta só com a contagem, sem nome nem telefone

**Independent Test**: Com a lista aberta, chegar um contato pelo WhatsApp e ver o aviso em até 15 s, sem a lista mexer.

---

### P1: Menu e navegação entre Next e Fastify ⭐ MVP

**User Story**: Como loja, quero o mesmo menu em toda tela do painel, sem notar qual delas é do Next.

**Why P1**: Com a troca tela a tela, o menu é o que costura as duas partes.

**Acceptance Criteria**:

1. The Next SHALL mostrar o menu com Contatos, Resultados, Funil e WhatsApp, nessa ordem, com o item da tela atual marcado
2. WHERE a loja tem alerta THEN o item Contatos SHALL mostrar o número de leads sem resposta, e SHALL escondê-lo quando é zero
3. WHEN a loja abre qualquer tela do `/painel` THEN o menu SHALL ter os mesmos itens, a mesma ordem e os mesmos endereços nas telas do Next e nas do Fastify, e SHALL marcar o item da tela atual
4. WHEN a loja usa "Trocar senha" THEN o sistema SHALL abrir `/senha`
5. WHEN a loja usa "Sair" numa tela do Next THEN o sistema SHALL encerrar a sessão e mandar para `/login`
6. WHEN a loja usa Resultados ou Funil THEN o sistema SHALL abrir a tela do Fastify, e Contatos SHALL voltar ao Next

**Independent Test**: Percorrer os quatro itens do menu e sair, conferindo o menu em cada tela.

---

### P1: Alertas de lead sem resposta no Next ⭐ MVP

**User Story**: Como loja com alerta, quero ver, ouvir e receber o aviso de lead sem resposta também na tela nova, sem reativar nada.

**Why P1**: O alerta é a razão de a loja deixar o TraceLead aberto.

**Acceptance Criteria**:

1. WHERE a loja tem alerta THEN o Next SHALL consultar `/painel/sem-resposta` a cada 30 segundos e manter o contador do menu e o bloco "Sem resposta" no estado devolvido
2. WHEN a loja usa "Não precisa responder" de um lead THEN o Next SHALL tirá-lo do bloco, baixar o contador e SHALL NOT recarregar a página
3. WHERE o navegador ativou o som e uma espera passa do prazo THEN o Next SHALL tocar o som uma vez por espera
4. WHERE o navegador ativou a notificação e uma espera passa do prazo THEN o Next SHALL mostrar uma notificação “Lead sem resposta” uma vez por espera, sem texto de conversa
5. WHEN a loja usa "Ativar alertas" THEN o Next SHALL mostrar as opções "Som" e "Notificação no Windows" e pedir a permissão do navegador
6. The Next SHALL reconhecer as escolhas e as esperas já avisadas que o navegador guardou, para a loja não reativar os alertas
7. WHILE o navegador bloqueia o som THEN o Next SHALL mostrar “Toque na tela para liberar o som dos alertas.”
8. WHILE o WhatsApp está desconectado THEN o bloco SHALL mostrar “WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.”
9. WHERE a loja não tem alerta THEN o Next SHALL NOT mostrar contador, controles nem bloco, e SHALL NOT consultar `/painel/sem-resposta`
10. IF a consulta de alertas falha THEN o Next SHALL manter o contador e o bloco como estão
11. WHEN a loja toca numa notificação THEN o sistema SHALL trazer à frente a janela de `/painel`, ou abrir uma
12. The sistema SHALL manter `GET /painel/sem-resposta`, `POST /painel/sem-resposta/:id/dispensar`, `/sw.js` e `/manifest.webmanifest` com o contrato de hoje, só acrescentando a lista de leads em dados e a resposta JSON, para as telas do Fastify seguirem funcionando

**Independent Test**: Deixar um lead passar do prazo com os alertas ativados e ver contador, bloco, som e notificação; depois dispensá-lo.

---

### P1: Acesso, segurança e troca da rota ⭐ MVP

**User Story**: Como responsável pelo produto, quero que o Next assuma `/painel` sem abrir brecha nem deixar rota duplicada.

**Why P1**: Sem isso a troca não é segura nem reversível.

**Acceptance Criteria**:

1. IF `/painel` é pedido sem sessão válida (sem cookie, token desconhecido, expirado ou de loja inativa) THEN o Next SHALL mandar para `/login` sem enviar dados da loja
2. IF o usuário logado é admin THEN o Next SHALL mandar `/painel` para `/admin`
3. IF o usuário ainda precisa trocar a senha THEN o Next SHALL mandar `/painel` para `/senha`
4. The Next SHALL identificar a loja somente pela sessão, ignorando qualquer identificador de loja enviado pelo navegador
5. The Next SHALL servir `/painel` com a CSP do Fastify, nonce novo por resposta e sem `unsafe-inline` nem `unsafe-eval`, e o navegador SHALL registrar zero violações
6. The Next SHALL carregar o estilo só de arquivos do próprio domínio
7. WHEN o Caddy recebe `/painel`, com ou sem parâmetros, `/painel/api/` ou `/painel/whatsapp` THEN o Caddy SHALL encaminhar o pedido ao Next, e os outros caminhos de `/painel/` SHALL continuar no Fastify
8. WHEN a troca é feita THEN o Fastify SHALL responder 404 a `GET /painel` e às ações `POST /painel/contatos/:id/venda`, `nao-comprou`, `reabrir`, `etapa` e `origem`
9. The sistema SHALL manter a suíte atual, o `typecheck` e o `build` sem falha
10. IF um pedido a `/painel/api/` chega sem sessão válida de loja THEN o Next SHALL responder 401 em JSON, sem dados da loja e sem redirecionar
11. The Next SHALL responder a `/painel/api/` com `Cache-Control: no-store`

**Independent Test**: Percorrer `/painel` sem sessão, como admin, como loja, e pedir as ações antigas ao Fastify.

---

### P2: Pronto para publicar

**User Story**: Como desenvolvedor, quero imagens e Compose de produção do Next, para publicar a etapa quando o usuário der o aval.

**Why P2**: O spike mostrou que a imagem de produção cresce de 574 MB para 993 MB só com as dependências do Next; sem separá-las a etapa não é publicável.

**Acceptance Criteria**:

1. The imagem do worker SHALL NOT conter os pacotes `next`, `react` nem `playwright`
2. The imagem do Next SHALL NOT conter dependências de desenvolvimento, `playwright` nem `typescript`
3. The `docker-compose.yml` de produção SHALL subir o worker e o Next, com a API interna sem porta publicada e o Next recriável sem reiniciar o worker
4. The `Caddyfile` de produção SHALL ter a rota de `/painel` e `/painel/whatsapp` para o Next e as demais para o Fastify
5. IF `INTERNAL_API_TOKEN` não está definido THEN o Compose de produção SHALL recusar subir o Next
6. The README SHALL descrever a ordem de publicação: o worker, com a migração do banco, antes do Next

**Independent Test**: Montar as duas imagens, listar seus pacotes e subir o Compose local de produção.

---

## Edge Cases

- IF o worker cai com a lista aberta THEN a lista SHALL continuar usável e o aviso de WhatsApp SHALL aparecer na próxima leitura
- IF a sessão expira com a lista aberta THEN a próxima ação ou consulta SHALL levar a `/login`
- WHEN a loja marca um contato numa aba e o abre noutra THEN a segunda aba SHALL mostrar o estado atual ao reler a lista
- IF o navegador bloqueia cookies THEN o Next SHALL funcionar sem lembrar os filtros

---

## Requirement Traceability

Each requirement gets a unique ID for tracking across design, tasks, and validation.

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NPC-01 | P1: Lista de contatos no Next | Design | Pending |
| NPC-02 | P1: Marcar contatos sem recarregar | Design | Pending |
| NPC-03 | P1: Filtros que não se desfazem | Design | Pending |
| NPC-04 | P1: Lista que avisa de contatos novos | Design | Pending |
| NPC-05 | P1: Menu e navegação entre Next e Fastify | Design | Pending |
| NPC-06 | P1: Alertas de lead sem resposta no Next | Design | Pending |
| NPC-07 | P1: Acesso, segurança e troca da rota | Design | Pending |
| NPC-08 | P2: Pronto para publicar | Design | Pending |

**Coverage:** 8 total, 0 mapped to tasks, 8 unmapped ⚠️

---

## Differences from the source

Só o que o produto desenha a mais ou de outro jeito que as capturas. Cada diferença é do pedido do usuário.

| Source shows | Product shows | Confirmed |
| ------------ | ------------- | --------- |
| Nenhum aviso sobre a lista | “N novos contatos” no topo da lista, quando chega contato novo | y - AD-003 |
| "Limpar" volta a `/painel` sem filtro | "Limpar" também esquece os filtros guardados no navegador | y - AD-003 |

## Sources

- ![contatos-desktop](captures/contatos-desktop.png) - binding - a lista de contatos, o menu, o bloco "Sem resposta" e Marcados hoje, a 1280 px
- ![contatos-mobile](captures/contatos-mobile.png) - binding - a mesma tela a 390 px, com o menu no topo
- ![venda-mobile](captures/venda-mobile.png) - binding - a janela "Registrar venda", a 390 px
- Telas capturadas do `/painel` atual (`src/views/panel.ts`), com dados de exemplo gerados para a captura; os nomes, valores e horários não são requisitos
- `.specs/features/nextjs-spike/result.md` - o que o spike provou e o que ficou por provar
- `.specs/features/unanswered-lead-alert/spec.md` - o comportamento do alerta que esta etapa reproduz

---

## Success Criteria

- [ ] Uma loja de teste percorre Contatos, marcação, filtros, alertas e menu no Next sem diferença visível das capturas
- [ ] Com a lista aberta, um contato novo aparece como aviso em até 15 s, sem a lista mexer
- [ ] Zero venda duplicada em 100 pedidos de marcação repetidos do mesmo contato
- [ ] A imagem do worker volta a ter o tamanho anterior ao spike (cerca de 574 MB)
