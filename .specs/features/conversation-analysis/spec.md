# Análise de atendimento Specification

**Approved**: 2026-11-23 - user: "tudo certo"

## Problem Statement

O TraceLead sabe de onde veio cada contato e se vendeu, mas não enxerga o atendimento: não registra quando a loja responde, nem o que foi dito. O gestor não consegue dizer se uma venda se perdeu por demora, por falta de follow-up ou por uma objeção mal tratada, e hoje não tem onde ler as conversas dos leads de uma loja local (anúncio, indicação, quem passou na frente).

## Goals

- [ ] O gestor vê, por loja e período, o tempo da primeira resposta, as conversas sem resposta, o follow-up e como isso se relaciona com vender ou não.
- [ ] O gestor lê, no `/admin`, qualquer conversa nova da loja (com ou sem ref), com texto e áudio, e registra uma ficha de leitura.
- [ ] Texto e áudio saem do sistema em até 60 dias após a última mensagem, ou na hora, quando o gestor limpa ou ignora a conversa.
- [ ] Nada do conteúdo aparece para a loja, nos CSVs do Google Ads ou nos relatórios.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Análise automática por IA e notas geradas por modelo | Decisão do usuário: "analise manual por enquanto" |
| Transcrição de áudio | O gestor ouve o áudio; fica como ideia futura |
| Guardar imagens, vídeos, documentos e figurinhas | Só aparece o marcador do tipo; o gestor vê o arquivo no WhatsApp da loja |
| A loja ver conversas, fichas ou métricas no `/painel` | Decisão do usuário: só o gestor lê |
| Reativar uma conversa limpa ou ignorada | Decisão do usuário: o que já foi analisado não volta a ser guardado |
| Conversas de clientes antigos (sem ref) | Decisão do usuário: "ignora clientes antigos" |
| Conversas em grupo, status e listas de transmissão | Já ficam de fora do TraceLead |
| Lojas no modo `cloud` (API da Meta) | O webhook só entrega mensagens recebidas; não há o lado da loja |
| Histórico anterior à ativação | Só mensagens que chegam depois de ligar o modo da loja |
| Backup de áudio e de texto | Decisão do usuário para o áudio; o texto segue a mesma regra (ver Assumptions) |
| Mudar o que vai ao Google Ads | Contatos, funil, vendas e CSVs ficam como estão |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Modo por loja | Três níveis: "Desligado" (padrão), "Só horários" (Fase 1) e "Conteúdo" (Fase 1 + texto e áudio); mudar para "Conteúdo" exige marcar que a loja autorizou | O texto exige aceite; as métricas não precisam de conteúdo | y |
| Conversas iniciadas pela loja (sem ref, sem contato) | Registradas como conversa sem contato, se o número não for um chat antigo; não viram lead | Loja local: a loja chama quem passou na frente | y |
| "Limpar conversa" × "Ignorar contato" | Limpar apaga texto e áudio e guarda horários e ficha; Ignorar apaga também horários e ficha. Os dois param de registrar mensagens do número e não mexem no contato, no funil, nas vendas nem na exportação | O usuário descreveu os dois botões com efeitos diferentes: um encerra a análise, o outro tira o contato da análise | y |
| Onde fica o texto | Em um arquivo SQLite separado (`conversations.db`), fora do backup, como o áudio | Os backups guardam 14 dias e vão ao rclone: um texto "limpo" continuaria lá | y |
| Horário comercial | Por loja, editável na tela de sistema da loja no `/admin` (sem mexer em código nem em `.env`), padrão segunda a sábado das 8h às 18h, no fuso da loja; mudar o horário vale para as métricas já registradas também | Usuário: "horário comercial precisa ser configurável no painel" | y |
| Faixas do tempo da primeira resposta | até 5 min · 5 a 30 min · 30 min a 2 h · mais de 2 h · sem resposta | Cortes usuais de atendimento por WhatsApp | y |
| "Sem resposta" | Nenhuma mensagem da loja em 24 h depois da primeira do cliente | Conversa dada como perdida no dia seguinte | y |
| "Follow-up" | Mensagem da loja enviada 24 h ou mais depois da última do cliente, sem o cliente ter respondido antes | Distingue retomada de resposta | y |
| Janela das métricas | Conversas cuja primeira mensagem do cliente caiu no período, padrão últimos 30 dias | Mesmo critério do filtro de datas do painel | y |
| Ao baixar a loja de "Conteúdo" | O conteúdo guardado dessa loja é apagado depois de confirmação; horários e fichas ficam | Retirar o aceite apaga o que dependia dele | y |
| Mensagem apagada ou editada no WhatsApp | Apagada para todos: o texto vira "[apagada pelo remetente]" e o áudio é removido; editada: guarda o texto novo | Respeita o que o remetente quis apagar | y |
| Nota da ficha | Fez = 2, Parcial = 1, Não fez = 0, "Não se aplica" fora da conta; a nota é mostrada como pontos/máximo (ex.: 9/12) | O gestor pediu uma nota calculada | y |
| Listas da ficha | Globais (mesmas para todas as lojas), editáveis no `/admin`; item em uso só pode ser ocultado | Decisão do usuário: "está otimo"; por loja fica para depois | y |
| Chave de criptografia | `CONVERSATION_KEY` no `.env` (AES-256-GCM); sem ela o modo "Conteúdo" não liga | A chave não pode ir junto com o banco | y |
| Local do áudio | Pasta `audio/` dentro do volume `data`, um arquivo criptografado por áudio, fora de `backups/` | Decisão do usuário | y |
| Retenção | 60 dias depois da última mensagem da conversa | Decisão do usuário | y |
| Clientes antigos | Mantém a regra de hoje: conversa antiga sem ref não é registrada; com ref vira lead e é registrada | Decisão do usuário | y |

**Open questions:** none - all resolved or logged above.

---

## User Stories

### P1: Registrar as mensagens dos dois lados ⭐ MVP

**User Story**: Como gestor, quero que o TraceLead registre quem falou e quando, nas conversas de cada loja, para medir o atendimento.

**Why P1**: Toda métrica e toda leitura parte daqui.

**Acceptance Criteria**:

1. WHERE a loja está em "Só horários" ou "Conteúdo", WHEN uma mensagem individual enviada ou recebida chega pela conexão Baileys THEN the system SHALL registrar remetente (cliente ou loja), horário e tipo (texto, áudio, imagem, vídeo, documento, figurinha ou outro).
2. WHERE a loja está em "Desligado", the system SHALL não registrar nenhuma mensagem.
3. The system SHALL ignorar mensagens de grupos, status, listas de transmissão e newsletters.
4. IF a mensagem do cliente vem de uma conversa antiga e não traz ref THEN the system SHALL não registrá-la.
5. WHEN a mensagem do cliente traz ref THEN the system SHALL registrá-la, mesmo que o número tenha histórico anterior.
6. IF a mensagem da loja é para um número cuja conversa é antiga e sem contato THEN the system SHALL não registrá-la.
7. WHEN a loja manda mensagem para um número novo, sem contato e sem histórico THEN the system SHALL abrir a conversa sem criar contato.
8. IF a mesma mensagem (mesmo id do WhatsApp) chega mais de uma vez THEN the system SHALL registrá-la uma só vez.
9. IF a mensagem é mais antiga que o limite de idade já aplicado às mensagens recebidas THEN the system SHALL não registrá-la, seja do cliente ou da loja.
10. WHEN uma mensagem da loja é registrada THEN the system SHALL manter intactos o contato, o funil, as vendas, a data da última mensagem do contato e a exportação.
11. IF o remetente é um número sem telefone resolvido THEN the system SHALL não registrar a mensagem e manter o aviso `lid-sem-telefone` no log.

**Independent Test**: Ligar "Só horários" numa loja, o cliente escreve e a loja responde 3 minutos depois: a conversa tem duas mensagens, uma de cada lado, com 3 minutos entre elas, e o contato não mudou.

---

### P1: Ver as métricas de atendimento ⭐ MVP

**User Story**: Como gestor, quero ver o tempo de resposta, as conversas sem resposta e o follow-up de uma loja, cruzados com anúncio e venda, para achar onde o atendimento perde vendas.

**Why P1**: É a Fase 1 aprovada pelo usuário.

**Acceptance Criteria**:

1. WHEN o gestor abre "Atendimento" no menu do cliente THEN the system SHALL mostrar as métricas das conversas cuja primeira mensagem do cliente caiu no período, padrão últimos 30 dias.
2. The system SHALL permitir escolher o período com "De / até" e com os atalhos Ontem, 7 dias e 30 dias.
3. The system SHALL mostrar quantas conversas caíram em cada faixa do tempo da primeira resposta: até 5 min, 5 a 30 min, 30 min a 2 h, mais de 2 h e sem resposta.
4. WHEN a loja não mandou nenhuma mensagem até 24 h depois da primeira do cliente THEN the system SHALL contar a conversa como "sem resposta".
5. The system SHALL mostrar a mediana do tempo da primeira resposta.
6. The system SHALL separar as conversas que começaram dentro do horário comercial das que começaram fora, cada grupo com suas faixas.
7. The system SHALL mostrar quantas conversas pararam (última mensagem há mais de 24 h) com a última palavra da loja e quantas com a última palavra do cliente.
8. WHEN a loja manda uma mensagem 24 h ou mais depois da última do cliente, sem resposta dele no intervalo, THEN the system SHALL contá-la como follow-up, e mostrar o total de follow-ups e quantas conversas tiveram pelo menos um.
9. The system SHALL mostrar, para cada faixa de resposta, quantas conversas viraram "vendeu", "não comprou" e "aberto".
10. The system SHALL permitir ver as mesmas contagens por origem (anúncio, site, maps, indicação, passou na frente, desconhecida) e por campanha.
11. WHERE existem conversas sem contato (iniciadas pela loja), the system SHALL contá-las nas métricas de resposta e deixá-las fora do cruzamento com venda e origem.
12. The system SHALL mostrar a data desde a qual a loja tem mensagens registradas.
13. IF a loja está em "Desligado" ou não tem conversas no período THEN the system SHALL mostrar um estado vazio dizendo o que ligar ou que não há conversas.

**Independent Test**: Três conversas de um dia, com a loja respondendo em 2 min, em 40 min e nunca: a tela mostra uma conversa em "até 5 min", uma em "30 min a 2 h" e uma "sem resposta", e a mediana é de 21 min.

---

### P1: Guardar texto e áudio por 60 dias ⭐ MVP

**User Story**: Como gestor, quero que o texto e o áudio das conversas fiquem guardados por um tempo limitado, protegidos e só para mim.

**Why P1**: Sem o conteúdo não há leitura.

**Acceptance Criteria**:

1. WHEN o gestor muda uma loja para "Conteúdo" THEN the system SHALL exigir a marcação "a loja autorizou guardar as conversas" e registrar quem marcou e quando.
2. IF `CONVERSATION_KEY` não está definida THEN the system SHALL impedir "Conteúdo" e mostrar o aviso no cadastro da loja.
3. WHERE a loja está em "Conteúdo", WHEN uma mensagem de texto é registrada THEN the system SHALL guardar o texto criptografado com AES-256-GCM, em um arquivo SQLite separado do banco principal.
4. WHERE a loja está em "Conteúdo", WHEN uma mensagem de áudio ou nota de voz é registrada THEN the system SHALL baixar o áudio e guardá-lo criptografado, em um arquivo na pasta `audio/`, fora do SQLite e fora de `backups/`.
5. IF o download do áudio falha THEN the system SHALL registrar a mensagem como "áudio indisponível" e seguir sem nova tentativa.
6. WHEN a mensagem é imagem, vídeo, documento ou figurinha THEN the system SHALL guardar só o marcador do tipo e a legenda, se houver.
7. WHEN o backup diário roda THEN the system SHALL deixar de fora o arquivo de conversas e a pasta `audio/`.
8. WHILE passaram 60 dias da última mensagem de uma conversa, the system SHALL apagar o texto e os áudios dela no job diário, mantendo horários, remetentes, tipos e a ficha.
9. WHEN o job de retenção roda THEN the system SHALL registrar a execução com o número de conversas e áudios apagados, como os outros jobs.
10. The system SHALL não mostrar texto nem áudio no `/painel`, nos CSVs, nos relatórios nem em logs.
11. WHEN o gestor baixa a loja de "Conteúdo" para outro modo e confirma THEN the system SHALL apagar todo o texto e os áudios guardados dessa loja.
12. WHEN o remetente apaga uma mensagem para todos THEN the system SHALL trocar o texto por "[apagada pelo remetente]" e remover o áudio.
13. WHEN o remetente edita uma mensagem de texto THEN the system SHALL guardar o texto novo no lugar do antigo.

**Independent Test**: Uma loja em "Conteúdo" recebe um texto e um áudio; no disco, `audio/` tem um arquivo ilegível sem a chave, o arquivo de backup do dia não contém o texto, e depois de 60 dias sem mensagens os dois sumiram, mas os horários continuam.

---

### P1: Ler conversas no admin ⭐ MVP

**User Story**: Como gestor, quero abrir uma lista de conversas da loja e ler cada uma, com texto e áudio, ao lado dos dados do contato.

**Why P1**: É o motivo de guardar o conteúdo.

**Acceptance Criteria**:

1. WHEN o gestor abre "Conversas" no menu do cliente THEN the system SHALL listar as conversas da loja, da mais recente para a mais antiga, com telefone, nome, origem, status, nota da ficha (se houver), última mensagem e quem falou por último.
2. The system SHALL permitir filtrar a lista por período, origem, resultado (aberto, vendeu, não comprou), situação (sem resposta da loja, primeira resposta acima de 30 min, parada há mais de 24 h, com follow-up) e ficha (sem ficha, com ficha).
3. The system SHALL permitir buscar por telefone ou nome.
4. WHEN o gestor usa "Sortear conversas" com um número N (padrão 5) THEN the system SHALL mostrar N conversas do filtro atual sem ficha, escolhidas ao acaso.
5. WHEN o gestor abre uma conversa THEN the system SHALL mostrar as mensagens em ordem de horário, cada uma com remetente, horário, texto, ou player de áudio, ou marcador do tipo.
6. WHEN a conversa tem contato THEN the system SHALL mostrar ao lado dela origem, campanha, etapa do funil, status e valor da venda.
7. IF o conteúdo da conversa já foi apagado (retenção ou limpeza) THEN the system SHALL mostrar os horários e remetentes e o aviso "Conteúdo apagado".
8. WHEN o gestor aperta o play de um áudio THEN the system SHALL tocar o áudio decifrado sem guardá-lo em cache do navegador.
9. IF um usuário que não é admin pede uma conversa ou um áudio THEN the system SHALL negar o acesso.
10. IF a loja não está em "Conteúdo" THEN the system SHALL mostrar as conversas só com horários e remetentes, e um aviso para ligar "Conteúdo".

**Independent Test**: Abrir uma conversa com texto e áudio: as mensagens aparecem na ordem, o áudio toca, e o login de uma loja recebe acesso negado para o mesmo endereço.

---

### P1: Limpar a conversa e ignorar o contato ⭐ MVP

**User Story**: Como gestor, quero encerrar uma análise apagando o conteúdo na hora, ou tirar um contato da análise, e nunca mais guardar mensagens dele.

**Why P1**: Pedido do usuário, e é o controle de privacidade do gestor.

**Acceptance Criteria**:

1. WHEN o gestor usa "Limpar conversa" e confirma THEN the system SHALL apagar o texto e os áudios dessa conversa e manter horários, remetentes e ficha.
2. WHEN o gestor usa "Ignorar contato" e confirma THEN the system SHALL apagar texto, áudios, horários, remetentes e ficha dessa conversa.
3. WHEN uma conversa é limpa ou ignorada THEN the system SHALL deixar de registrar qualquer mensagem, do cliente ou da loja, desse número.
4. WHEN uma conversa é limpa ou ignorada THEN the system SHALL manter o contato, o funil, as vendas e os CSVs como estão, e continuar atualizando o contato com as novas mensagens recebidas.
5. The system SHALL pedir confirmação dizendo que a ação não pode ser desfeita.
6. WHERE o contato aparece na lista de contatos do cliente, the system SHALL oferecer "Ignorar contato" ali e na tela da conversa.
7. The system SHALL oferecer "Limpar conversa" na tela da conversa.
8. IF uma mensagem do número chega enquanto a limpeza ou a exclusão está em andamento THEN the system SHALL descartá-la sem registrar.
9. IF o número já foi limpo ou ignorado THEN the system SHALL tratar uma segunda ação como já concluída, sem erro.
10. The system SHALL manter o bloqueio do número depois da retenção e depois da exclusão do contato.

**Independent Test**: Limpar uma conversa lida: o texto some, a ficha fica, uma nova mensagem do mesmo número não aparece na conversa, e o contato segue na lista de contatos.

---

### P1: Ligar a análise por loja ⭐ MVP

**User Story**: Como gestor, quero escolher, para cada loja, quanto do atendimento é registrado e em que horário ela atende.

**Why P1**: Sem o modo por loja, nada é registrado.

**Acceptance Criteria**:

1. WHEN o gestor abre a tela de sistema de uma loja THEN the system SHALL mostrar o modo de análise ("Desligado", "Só horários", "Conteúdo"), padrão "Desligado".
2. The system SHALL permitir ao gestor definir e alterar o horário comercial da loja nessa tela, dia a dia, com início e fim ou "fechado", padrão segunda a sábado das 8h às 18h.
3. WHEN o gestor altera o horário comercial THEN the system SHALL usar o novo horário em todas as métricas de "Atendimento", inclusive das conversas já registradas.
4. WHEN o gestor muda o modo THEN the system SHALL passar a valer só para as mensagens seguintes, sem apagar o que já foi registrado, salvo o que a história "Guardar texto e áudio" manda apagar.
5. IF o horário informado tem início depois do fim THEN the system SHALL recusar e mostrar o erro.
6. The system SHALL mostrar na tela de sistema a data da última mensagem registrada e quantos áudios ficaram indisponíveis nos últimos 7 dias.

**Independent Test**: Uma loja nova mostra "Desligado"; ao ligar "Só horários", as mensagens seguintes passam a ser registradas.

---

### P2: Ficha de leitura

**User Story**: Como gestor, quero registrar minha leitura de cada conversa numa ficha padronizada, para virar relatório.

**Why P2**: Transforma a leitura em dado, mas a leitura já funciona sem ela.

**Acceptance Criteria**:

1. WHEN o gestor abre uma conversa THEN the system SHALL mostrar a ficha ao lado das mensagens.
2. The system SHALL oferecer na ficha: qualidade do lead (bom, médio, ruim), motivo de perda (uma escolha), objeções (várias), seis critérios (abertura, descoberta, oferta, objeções, condução, follow-up) com Fez, Parcial, Não fez ou Não se aplica, os marcadores "Bom exemplo" e "Precisa de treinamento", e uma observação de até 2000 caracteres.
3. The system SHALL calcular a nota da ficha com Fez = 2, Parcial = 1 e Não fez = 0, deixando "Não se aplica" fora do total e do máximo, e mostrá-la como pontos/máximo.
4. WHERE a conversa tem uma venda registrada, the system SHALL ocultar o motivo de perda.
5. WHEN o gestor salva a ficha THEN the system SHALL guardar a data e permitir editá-la depois.
6. WHILE o conteúdo da conversa foi apagado, the system SHALL manter a ficha e deixá-la editável.
7. The system SHALL permitir ao gestor adicionar, renomear e ocultar motivos de perda e objeções, e renomear os critérios, em uma tela do `/admin`.
8. IF um motivo ou objeção em uso é removido THEN the system SHALL apenas ocultá-lo das novas fichas, mantendo-o nas fichas já feitas.
9. WHERE a conversa não tem contato, the system SHALL aceitar a ficha do mesmo jeito.

**Independent Test**: Ler uma conversa, marcar "Preço" como motivo, dois critérios "Fez" e um "Parcial": a ficha mostra 5/6 e a conversa aparece na lista com essa nota.

---

### P2: Relatório das fichas

**User Story**: Como gestor, quero ver o que as fichas mostram por loja e período.

**Why P2**: É o retorno da leitura, depois que há fichas.

**Acceptance Criteria**:

1. WHEN o gestor abre "Leituras" no menu do cliente THEN the system SHALL mostrar, para o período, quantas conversas têm ficha e a nota média.
2. The system SHALL mostrar a contagem de cada motivo de perda e de cada objeção.
3. The system SHALL mostrar, para cada critério, a parcela de conversas em Fez, Parcial e Não fez, e apontar o critério com mais "Não fez".
4. The system SHALL mostrar a nota média das conversas que viraram venda e das que não viraram.
5. The system SHALL mostrar a qualidade do lead contra o resultado (vendeu, não comprou, aberto).
6. The system SHALL mostrar a nota média por faixa de tempo da primeira resposta.
7. IF o período tem menos de 5 fichas THEN the system SHALL avisar que há poucas fichas para tirar conclusões.

**Independent Test**: Com 6 fichas, 3 de venda e 3 sem venda, a tela mostra as duas notas médias e o critério com mais "Não fez".

---

## Edge Cases

- WHEN a loja recebe uma rajada de mensagens iguais reenviadas pelo WhatsApp THEN the system SHALL gravar uma só.
- IF o disco ou a pasta `audio/` não aceita gravação THEN the system SHALL registrar a mensagem como "áudio indisponível" e seguir.
- IF a descriptografia de um texto ou áudio falha (chave trocada) THEN the system SHALL mostrar "Conteúdo ilegível" naquela mensagem e continuar mostrando as outras.
- WHEN o gestor troca `CONVERSATION_KEY` THEN the system SHALL mostrar "Conteúdo ilegível" no conteúdo guardado com a chave antiga até a retenção apagá-lo, e o `.env.example` SHALL dizer isso.
- IF uma conversa tem milhares de mensagens THEN the system SHALL mostrar as mais recentes primeiro com paginação de 200 mensagens.
- WHEN um contato é apagado pela CLI `purge-old-contacts` THEN the system SHALL manter as mensagens, a ficha e o bloqueio do número.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| MSG-01 | P1: Registrar as mensagens dos dois lados | Design | Verified |
| MET-01 | P1: Ver as métricas de atendimento | Design | Verified |
| ARQ-01 | P1: Guardar texto e áudio por 60 dias | Design | Verified |
| LER-01 | P1: Ler conversas no admin | Design | Verified |
| ENC-01 | P1: Limpar a conversa e ignorar o contato | Design | Verified |
| CFG-01 | P1: Ligar a análise por loja | Design | Verified |
| FIC-01 | P2: Ficha de leitura | Design | Verified |
| REL-01 | P2: Relatório das fichas | Design | Verified |

**ID format:** `[CATEGORY]-[NUMBER]`

**Coverage:** 8 total, 8 mapped to tasks, 8 verified (self-verified, see verification.md)

---

## Sources

- Conversa de 2026-11-23 com o usuário - decisões em `context.md`.
- `PRODUCT.md`, `src/services/baileysInbound.ts`, `src/jobs/backup.ts` - regras atuais que esta feature muda ou respeita.

---

## Success Criteria

- [ ] Em uma loja ligada, o gestor abre "Atendimento" e vê as faixas de resposta do mês sem ler nenhuma conversa.
- [ ] O gestor lê uma conversa com texto e áudio, preenche a ficha e depois a limpa, sem sobrar texto nem áudio no disco.
- [ ] Nenhum texto ou áudio aparece no backup, no `/painel`, nos CSVs ou nos logs.
