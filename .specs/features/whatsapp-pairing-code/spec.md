# Conexão do WhatsApp por código Specification

**Approved**: 2026-12-08 - user: "Spec aprovda, siga em frente e está permitido commitar"

## Problem Statement

Hoje a loja só conecta o WhatsApp escaneando um QR code, e o celular não consegue escanear o QR que ele mesmo mostra. A loja que só tem o celular fica sem como conectar e depende de um computador ou de um segundo aparelho. O WhatsApp aceita ligar um aparelho por código de 8 caracteres digitado no próprio celular; o TraceLead passa a oferecer essa via.

## Goals

- [ ] Uma loja com um único celular conecta o WhatsApp só por ele, em menos de 2 minutos, sem câmera e sem computador.
- [ ] O QR code continua funcionando como hoje para quem está no computador.
- [ ] O número e o código nunca aparecem em log, em CSV nem no `/admin`.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Conectar a loja no modo Cloud API | Esse modo é configurado pelo gestor e não tem sessão a ligar |
| O gestor conectar pela loja, com o número no cadastro | Usuário: "A loja digita na hora" |
| Guardar o número digitado | O número só serve para pedir o código; depois da conexão o painel mostra o número que o WhatsApp devolve |
| Tirar o QR code | Usuário: "Sim, as duas formas" |
| Números fora do Brasil | O produto atende lojas brasileiras; ver Assumptions |
| Mudar o que o TraceLead faz depois de conectado | A sessão, o histórico e a recepção seguem como estão |
| Atribuição de anúncios da Meta | Está em `.specs/BACKLOG.md` |

---

## Assumptions & Open Questions

**Definições usadas nos critérios.** *Estados sem sessão*: `desconectado`, `desconectado_logout`, `qr_expirado`, `codigo_expirado` e `substituida`. *Número válido*: 10 ou 11 dígitos (DDD + número), depois de tirar espaços, parênteses, hífens, `+` e um `55` inicial. *Código*: os 8 caracteres que o WhatsApp devolve para o número.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Mecanismo | Código de pareamento do WhatsApp (Baileys `requestPairingCode`) | Usuário: "Código de pareamento (Recomendado)" | y |
| QR code | Continua, ao lado do código | Usuário: "Sim, as duas formas (Recomendado)" | y |
| Número | A loja digita na hora; não é guardado | Usuário: "A loja digita na hora (Recomendado)" | y |
| Só números do Brasil | Aceita DDD + número, com ou sem `+55`; não aceita outros países | As lojas são brasileiras e o painel já formata telefone brasileiro | n |
| Validade do código | 2 minutos, o mesmo prazo do QR | Reaproveita `QR_TIMEOUT_MS`; o WhatsApp não publica prazo | n |
| Estado novo | `aguardando_codigo` (com o código) e `codigo_expirado` | Espelham `aguardando_qr` e `qr_expirado` | n |
| Mostrar o código | Em grupos de 4 (`ABCD-EFGH`), em letra grande, com botão "Copiar código" | Facilita digitar no mesmo aparelho | n |
| Rótulos dos botões | "Receber código" e "Conectar com QR code" | Verbos curtos, no estilo do painel | n |
| Login abandonado | Código expirado ou cancelado apaga o login incompleto | O pedido grava `me` nas credenciais, e `resume()` reabriria esse login a cada reinício | n |

Dimensões: validação (número), falha (WhatsApp recusa o pedido, socket cai), repetição (toque duplo em "Receber código", código pedido de novo), acesso (a loja só vê o código dela; o gestor não vê o código), concorrência (QR e código no mesmo socket), ciclo de vida (expiração, login abandonado), observabilidade (log sem número nem código) e transições (estados novos em `/painel`, `/painel/whatsapp` e `/admin`) têm critérios. Limite de requisições: N/A, o worker já limita uma sessão por loja e o número de sessões.

**Open questions:** none - all resolved or logged above. As linhas com `n` são defaults para você corrigir ao aprovar.

---

## User Stories

### P1: Conectar o WhatsApp pelo celular, com código ⭐ MVP

**User Story**: Como dono de loja, quero conectar o WhatsApp digitando um código no próprio celular, sem escanear QR, para não depender de um computador.

**Why P1**: É o pedido. Sem isso a loja de um celular só não conecta.

**Acceptance Criteria**:

1. WHILE a loja Baileys está em um estado sem sessão, the system SHALL mostrar em `/painel/whatsapp` o campo "Número do WhatsApp (com DDD)", o botão "Receber código" e o botão "Conectar com QR code".
2. WHEN a loja informa um número válido e usa "Receber código" THEN the system SHALL abrir a sessão e pedir ao WhatsApp o código desse número.
3. WHILE a sessão está em `aguardando_codigo`, the system SHALL mostrar o código em grupos de 4 (`ABCD-EFGH`) e as instruções "No celular, abra o WhatsApp, vá em Aparelhos conectados, toque em Conectar um aparelho, depois em Conectar com número de telefone e digite o código.".
4. WHILE a sessão está em `aguardando_codigo`, the system SHALL NOT mostrar o QR code.
5. WHEN a loja usa "Copiar código" THEN the system SHALL copiar os 8 caracteres, sem hífen, para a área de transferência e trocar o texto do botão para "Copiado" por 3 segundos.
6. WHEN a loja digita o código no WhatsApp e ele é aceito THEN the system SHALL passar a `conectado` e mostrar o número devolvido pelo WhatsApp, como na conexão por QR.
7. WHEN a loja usa "Conectar com QR code" THEN the system SHALL abrir a sessão e mostrar o QR como hoje.
8. WHILE a tela está em `aguardando_codigo`, the system SHALL atualizá-la sozinha a cada 2 segundos, como faz em `aguardando_qr`.

**Independent Test**: Numa loja desconectada, abrir `/painel/whatsapp` num celular de 390 px, digitar o número, tocar em "Receber código", ver o código, digitá-lo no WhatsApp do mesmo aparelho e ver "Conectado" com o número.

---

### P1: Número inválido e falhas ⭐ MVP

**User Story**: Como dono de loja, quero saber o que fazer quando o número está errado ou o WhatsApp não gera o código.

**Why P1**: Sem mensagem clara, a loja repete o erro sem saber qual é.

**Acceptance Criteria**:

1. IF o número digitado não é válido THEN the system SHALL mostrar "Digite o número com DDD, por exemplo (11) 91234-5678." e não pedir nada ao worker.
2. WHEN a loja digita o número com espaços, parênteses, hífens, `+` ou `55` à frente THEN the system SHALL aceitá-lo e usar `55` + DDD + número.
3. IF o WhatsApp recusa o pedido de código, ou o socket fecha antes de o código chegar, THEN the system SHALL voltar a um estado sem sessão e mostrar "Não foi possível gerar o código. Confira o número e tente de novo.".
4. IF o worker não responde ao pedido THEN the system SHALL mostrar a mensagem de indisponibilidade que a tela já usa.
5. IF a loja usa "Receber código" duas vezes seguidas THEN the system SHALL manter uma única sessão e um único código.
6. IF a sessão já está ativa (`conectando`, `aguardando_qr`, `aguardando_codigo`, `reconectando` ou `conectado`) THEN the system SHALL ignorar um novo pedido de código e manter o estado.

**Independent Test**: Digitar `123` e ver a mensagem sem chamada ao worker; com o socket falso recusando o código, ver o estado sem sessão e a mensagem de falha.

---

### P1: Expiração e login incompleto ⭐ MVP

**User Story**: Como dono de loja, quero que um código esquecido expire sem deixar a conexão em estado estranho.

**Why P1**: O pedido de código grava credenciais parciais; sem limpeza, o reinício do worker reabriria um login que nunca terminou.

**Acceptance Criteria**:

1. WHEN passam 2 minutos em `aguardando_codigo` sem conexão THEN the system SHALL fechar o socket e passar a `codigo_expirado`.
2. WHILE a sessão está em `codigo_expirado`, the system SHALL mostrar "Código expirado." e o botão "Receber novo código", com o campo do número.
3. WHEN o código expira, ou o gestor usa "Desconectar" durante `aguardando_codigo`, THEN the system SHALL apagar as credenciais salvas dessa loja.
4. IF o worker reinicia durante `aguardando_codigo` THEN the system SHALL abrir a loja em `desconectado`, sem sessão e sem reabrir um login incompleto.
5. WHEN uma loja já conectada é desconectada pelo celular (401) THEN the system SHALL mostrar o estado `desconectado_logout` com os dois caminhos de conexão.

**Independent Test**: Com o relógio falso, esperar 2 minutos em `aguardando_codigo`, ver `codigo_expirado` e a tabela de credenciais vazia; reiniciar o worker nesse estado e ver `desconectado`.

---

### P2: Estados novos nas outras telas

**User Story**: Como gestor e como loja, quero que o novo estado apareça certo em toda parte, para não ver "desconhecido".

**Why P2**: A conexão funciona sem isso, mas a tela inicial e o `/admin` mostrariam estado sem texto.

**Acceptance Criteria**:

1. WHILE a sessão está em `aguardando_codigo`, the system SHALL mostrar em `/admin` → Sistema o rótulo "Aguardando o código ser digitado" com tom de aviso.
2. WHILE a sessão está em `codigo_expirado`, the system SHALL mostrar em `/admin` → Sistema o rótulo "Código expirado" com tom de erro.
3. WHILE a sessão está em `aguardando_codigo`, the system SHALL mostrar em `/painel` o aviso de conexão em andamento que já vale para `aguardando_qr`.
4. WHEN o gestor usa "Desconectar" em `aguardando_codigo` THEN the system SHALL encerrar a sessão, como em `aguardando_qr`.
5. WHERE a tela `/painel/whatsapp` é aberta a 390 px, the system SHALL mostrar o campo, o código e os botões sem rolagem horizontal.

**Independent Test**: Com a sessão em `aguardando_codigo`, abrir `/admin` Sistema e `/painel` e ver os textos acima.

---

### P2: Privacidade do número e do código

**User Story**: Como gestor, quero garantir que o número digitado e o código não vazem.

**Why P2**: O código liga um aparelho à conta WhatsApp da loja; quem o lê dentro de 2 minutos pode usá-lo.

**Acceptance Criteria**:

1. The system SHALL NOT gravar o número digitado, nem o código, em log, no banco, em CSV nem em relatório.
2. The system SHALL entregar o código só à loja dona da sessão, pela API interna autenticada.
3. WHILE a loja usa a conexão por código, the system SHALL mandar o número só do formulário para o worker, sem usá-lo em endereço, `query string` nem cabeçalho.

**Independent Test**: Conectar com um número de teste e procurar o número e o código nos logs e no arquivo do banco: nenhum aparece.

---

## Edge Cases

- IF a loja digita o número de outra pessoa THEN the system SHALL mostrar o código e não impedir; quem digita o código no WhatsApp daquele número decide, e o login é da conta que o digitou.
- IF o número digitado não tem WhatsApp THEN the system SHALL tratar como recusa do WhatsApp, com a mensagem de falha.
- IF o limite de sessões foi atingido THEN the system SHALL mostrar a mensagem de limite que a tela já usa.
- WHEN a loja toca em "Conectar com QR code" depois de ver o código expirado THEN the system SHALL apagar o login incompleto e abrir o QR.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| PAIR-01 | P1: Conectar com código | Specify | Pending |
| PAIR-02 | P1: Número inválido e falhas | Specify | Pending |
| PAIR-03 | P1: Expiração e login incompleto | Specify | Pending |
| PAIR-04 | P2: Estados novos nas outras telas | Specify | Pending |
| PAIR-05 | P2: Privacidade do número e do código | Specify | Pending |

**Coverage:** 5 total, 0 mapped to tasks, 5 unmapped ⚠️

---

## Sources

- Pedido do usuário, 2026-12-08: "tornar mais fácil de conectar a plataforma ao whatsapp pelo celular, sem depender de PC".
- Respostas do usuário: "Código de pareamento (Recomendado)", "Sim, as duas formas (Recomendado)", "A loja digita na hora (Recomendado)".
- `node_modules/baileys/lib/Socket/socket.js:596` - `requestPairingCode(phoneNumber)` grava `creds.me` e devolve o código.

---

## Success Criteria

- [ ] Uma loja sem computador conecta o WhatsApp só pelo celular.
- [ ] O fluxo por QR passa nos mesmos testes de antes, sem mudança.
- [ ] Nenhum log, CSV ou relatório contém o número digitado nem o código.
