# Teste inicial da migração para Next.js Specification

**Approved**: 2026-11-28 - user: "aprovo"

## Problem Statement

O painel e o admin vão passar de HTML com HTMX para Next.js, para o usuário, que trabalha com React, manter o código com mais facilidade e ter telas mais interativas. Antes de migrar, é preciso saber se o Next convive com o que já existe: o banco SQLite, o login, as sessões do WhatsApp no processo atual, o Caddy e a política de segurança. O teste leva de 1 a 2 dias e usa uma tela, a de WhatsApp da loja.

## Goals

- [ ] Cada uma das cinco dúvidas (banco e serviços, login, estado e QR pelo worker, divisão no Caddy, CSP com nonce) termina como "funciona" ou "não funciona", com a evidência.
- [ ] A estimativa da migração é refeita a partir do que o teste mostrar.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Deploy ou qualquer mudança na VPS | O teste roda só na máquina local |
| Migrar outras telas, inclusive a de login | Basta provar que o login atual vale no Next |
| Menu, alerta de lead sem resposta, som e notificação na tela do Next | Entram na migração do painel |
| Visual igual ao atual | O teste prova a arquitetura, não o desenho |
| Interatividade nova | Entra na especificação da migração |
| Separar o worker em um processo sem telas | O Fastify atual faz o papel de worker enquanto ainda serve as outras telas |
| Mover jobs, `/webhook`, `t.js` e a coleta do rastreamento | Continuam no Fastify, sem mudança |
| Trocar banco, ORM ou biblioteca do WhatsApp | Não é o que está sendo testado |

---

## Assumptions & Open Questions

**Definições usadas nos critérios.** *Next*: o app Next.js (App Router) deste teste, em build de produção. *Worker*: o processo Fastify atual, que mantém as sessões do WhatsApp e os jobs, acrescido de uma API interna. *Tela de teste*: `/painel/whatsapp` servida pelo Next. *Loja*: o cliente do usuário logado.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Framework | Next.js com App Router | Usuário: "prefiro nextjs mesmo" | y |
| Tela de teste | A de WhatsApp da loja, com ver estado, ver QR, conectar e desconectar | Exercita banco, login, worker e CSP numa tela só; conectar e desconectar provam a ida de comandos ao worker | y |
| Ambiente | Local, com Docker Compose e Caddy em `localhost` | Nada de produção precisa mudar para responder às dúvidas | y |
| Destino do código | Branch própria; se o teste passar, vira a base da migração; não entra na `master` antes disso | Evita refazer a base e não afeta o produto | y |
| Base da branch | `feat/unanswered-lead-alert` | Está 19 commits à frente da `master` local e a migração precisa partir dos alertas | y |
| Pareamento real | Obrigatório só exibir o QR; parear usa um número de teste, nunca o de uma loja | O Baileys não é oficial e o número pode ser banido; uma cópia do login permite se passar pelo aparelho | y |
| Papel de worker no teste | O Fastify atual ganha a API interna | AD-001 continua valendo durante o teste; a separação definitiva exigirá uma decisão nova que o substitua | y |
| Migrações do banco | Só o worker executa | Dois processos não devem migrar o mesmo banco | y |
| Proteção da API interna | Variável `INTERNAL_API_TOKEN`, rede interna do Docker e nenhuma rota no Caddy | Proposta aceita junto com o desenho do worker, ao pedir esta especificação | y |
| Espera máxima pelo worker | 3 segundos | O worker está na mesma máquina | y |
| Atualização do estado | A cada 2 segundos enquanto a conexão está em andamento | É o que a tela atual faz | y |
| CSP | A política atual, com nonce por requisição somado ao `script-src` | Mantém o nível de proteção de hoje | y |
| Prazo do teste | 2 dias úteis; o que não fechar é registrado como "não provado" | Usuário recebeu a proposta "teste de 1 a 2 dias" | y |

**Open questions:** none - todas resolvidas na tabela acima, confirmadas na aprovação.

Dimensões: acesso, validação da origem, falha do worker, concorrência no banco, ciclo de vida da sessão de login e registro de segredos têm critérios. Repetição de comando: conectar já ignora uma sessão ativa. Limite de requisições: N/A, o login continua no Fastify e a API é interna. Métricas: N/A para um teste local.

---

## User Stories

### P1: Banco e serviços atuais no Next ⭐ MVP

**User Story**: Como desenvolvedor, quero que o Next use o banco e os serviços atuais para não reescrever a regra de negócio.

**Why P1**: Sem isso, a estimativa de reaproveitamento cai.

**Acceptance Criteria**:

1. WHEN a tela de teste é pedida THEN o Next SHALL obter o usuário, a loja e os motivos de alerta da conexão pelas funções que já existem em `src/services`, sem cópia delas no código do Next.
2. The Next SHALL abrir o banco sem executar migrações.
3. WHILE o worker grava no banco, WHEN o Next atende 100 pedidos que também gravam nele THEN o sistema SHALL concluir os dois conjuntos de gravações sem erro de banco ocupado.
4. WHEN a suíte atual (`npm test`), o `npm run typecheck` e o `npm run build` rodam na branch do teste THEN os três SHALL terminar sem falha.

**Independent Test**: Abrir a tela com um banco local populado e conferir o aviso de conexão de uma loja com cliques e sem mensagens.

---

### P1: Login atual vale no Next ⭐ MVP

**User Story**: Como loja, quero entrar uma vez e usar telas do Fastify e do Next sem novo login.

**Why P1**: Sem sessão única, não há migração aos poucos.

**Acceptance Criteria**:

1. WHEN um usuário de loja que entrou pelo `/login` do Fastify abre a tela de teste THEN o Next SHALL mostrar a tela sem pedir login.
2. IF a tela de teste é pedida sem sessão válida (sem cookie, token desconhecido, expirada ou de loja inativa) THEN o Next SHALL redirecionar para `/login` sem enviar dados da loja.
3. IF o usuário logado é admin THEN o Next SHALL redirecionar para `/admin`.
4. IF o usuário ainda precisa trocar a senha THEN o Next SHALL redirecionar para `/senha`.
5. WHEN o Next atende um pedido que renova a sessão THEN o Next SHALL reenviar o cookie `sid` com a nova validade e os mesmos atributos usados pelo Fastify.
6. WHEN o usuário sai pelo Fastify e pede a tela de teste de novo THEN o Next SHALL redirecionar para `/login`.
7. IF um pedido de conectar ou desconectar chega com `Origin` de outro host THEN o Next SHALL recusá-lo sem chamar o worker.

**Independent Test**: Entrar em `/login`, abrir a tela, sair e abrir de novo.

---

### P1: Estado e QR vindos do worker ⭐ MVP

**User Story**: Como loja, quero conectar o WhatsApp pela tela do Next.

**Why P1**: É a maior dúvida da arquitetura com dois processos.

**Acceptance Criteria**:

1. WHEN a tela de teste abre THEN o Next SHALL mostrar o estado que o worker informa para a loja, com um texto distinto para cada um dos oito estados de `SessionStatus`.
2. WHILE o estado é `aguardando_qr` a tela SHALL mostrar como QR code o código atual informado pelo worker.
3. WHILE o estado é `conectando`, `aguardando_qr` ou `reconectando` a tela SHALL consultar o estado a cada 2 segundos, sem recarregar a página.
4. WHEN a loja usa "Conectar WhatsApp", "Gerar novo QR" ou "Reconectar WhatsApp" THEN o sistema SHALL pedir a conexão ao worker e mostrar o estado resultante sem recarregar a página.
5. WHEN a loja usa "Desconectar" e confirma THEN o sistema SHALL pedir a desconexão ao worker e mostrar "Desconectado" sem recarregar a página.
6. IF o worker responde que o limite de conexões foi atingido THEN a tela SHALL mostrar "Limite de conexões atingido".
7. WHERE a loja usa o modo `cloud` a tela SHALL informar que não há nada para conectar, sem oferecer botão.
8. IF o worker não responde em 3 segundos ou responde com erro THEN a tela SHALL mostrar "Não foi possível consultar o WhatsApp. Tente de novo em instantes.", sem afirmar que ele está desconectado.
9. The Next SHALL identificar a loja somente pela sessão, ignorando qualquer identificador de loja enviado pelo navegador.
10. IF um pedido à API interna chega sem o token correto THEN o worker SHALL responder 401 sem consultar nem alterar sessões.
11. IF `INTERNAL_API_TOKEN` não está definido THEN o worker SHALL manter a API interna desligada.
12. The sistema SHALL manter o conteúdo do QR e o token fora dos logs.

**Independent Test**: Conectar pela tela, ver o QR, derrubar o worker e ver a mensagem de falha.

---

### P1: Caddy divide as rotas ⭐ MVP

**User Story**: Como desenvolvedor, quero publicar uma tela do Next por vez no mesmo endereço.

**Why P1**: É o que permite migrar aos poucos.

**Acceptance Criteria**:

1. WHEN o Caddy recebe `/painel/whatsapp` ou um caminho sob `/_next/` THEN o Caddy SHALL encaminhar o pedido ao Next.
2. WHEN o Caddy recebe qualquer outro caminho THEN o Caddy SHALL encaminhar o pedido ao Fastify.
3. IF um pedido externo tenta alcançar a API interna THEN o sistema SHALL não entregar nenhuma resposta dela.
4. WHEN só o serviço do Next é recriado THEN o worker SHALL continuar no ar com o mesmo contêiner, sem reiniciar.

**Independent Test**: Subir o Compose local, percorrer as rotas e recriar só o Next.

---

### P1: CSP com nonce ⭐ MVP

**User Story**: Como responsável pelo produto, quero que a tela em Next não enfraqueça a proteção atual.

**Why P1**: O Next usa scripts embutidos, que a política de hoje bloqueia.

**Acceptance Criteria**:

1. WHEN o Next entrega uma página HTML THEN o Next SHALL enviar a CSP atual com um nonce somado ao `script-src`, sem `unsafe-inline` nem `unsafe-eval` em nenhuma diretiva.
2. WHEN a mesma página é pedida duas vezes THEN o Next SHALL usar um nonce diferente em cada resposta.
3. WHEN a tela de teste é usada no navegador (abrir, conectar, ver o QR e desconectar) THEN o navegador SHALL registrar zero violações de CSP.
4. WHEN o Next entrega uma página HTML THEN o Next SHALL enviar `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` e `Cache-Control: no-store`.

**Independent Test**: Conferir os cabeçalhos e o console do navegador no build de produção.

---

### P1: Resultado do teste ⭐ MVP

**User Story**: Como dono do projeto, quero um resultado escrito para decidir se sigo com a migração.

**Why P1**: É o produto do teste.

**Acceptance Criteria**:

1. WHEN o teste termina ou o prazo acaba THEN o relatório `result.md`, na pasta desta especificação, SHALL registrar para cada uma das cinco dúvidas "funciona", "não funciona" ou "não provado", com a evidência.
2. WHEN o relatório é escrito THEN o relatório SHALL listar os ajustes necessários no código atual, os problemas encontrados e a nova estimativa da migração com o que a sustenta.

**Independent Test**: Ler o relatório e decidir sem precisar abrir o código.

---

### P1: Recuperação depois de falha do worker

Acrescentada pela verificação independente: sem isso, uma falha única parava a atualização até a página ser recarregada, o que a tela atual não faz.

**User Story**: Como loja, quero que a tela volte sozinha quando o worker voltar.

**Why P1**: Um deploy do worker no meio da leitura do QR deixaria a tela parada.

**Acceptance Criteria**:

1. WHILE a tela mostra a mensagem de falha na consulta ao worker a tela SHALL consultar a cada 2 segundos e, quando o worker responder, mostrar o estado sem a mensagem e sem recarregar a página.

**Independent Test**: Derrubar o worker com a tela aberta, subir de novo e ver o estado voltar.

---

## Edge Cases

Falha e limite do worker, sessão inválida, modo `cloud`, origem estranha e API sem token estão nos critérios das histórias acima.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NEXT-01 | P1: Banco e serviços atuais no Next | Execute | Implementing |
| NEXT-02 | P1: Login atual vale no Next | Execute | Implementing |
| NEXT-03 | P1: Estado e QR vindos do worker | Execute | Implementing |
| NEXT-04 | P1: Caddy divide as rotas | Execute | Implementing |
| NEXT-05 | P1: CSP com nonce | Execute | Implementing |
| NEXT-06 | P1: Resultado do teste | Execute | Implementing |
| NEXT-07 | P1: Recuperação depois de falha do worker | Execute | Implementing |

---

## Sources

- Conversa de 2026-11-28 - motivo ("Eu trabalho com React. Quero deixar mais fácil para eu fazer manutenção e quero trazer mais interatividade as telas"), escolha ("prefiro nextjs mesmo") e pedido ("pode escrever a especificação do teste inicial")
- `.specs/STATE.md` AD-001 - sessões do Baileys no mesmo processo do servidor
- `src/routes/auth.ts`, `src/services/auth.ts` - sessão, troca obrigatória de senha e checagem de origem
- `src/services/whatsappSessions.ts`, `src/views/whatsapp.ts` - estados, textos e ações da tela
- `src/app.ts`, `Caddyfile`, `src/db/client.ts` - CSP, proxy e abertura do banco

---

## Success Criteria

- [ ] As cinco dúvidas têm resposta com evidência em até 2 dias úteis.
- [ ] O usuário consegue decidir entre seguir, ajustar o plano ou parar.
