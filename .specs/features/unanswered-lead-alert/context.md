# Alerta de lead sem resposta e resumo diário Context

**Gathered:** 2026-11-28
**Spec:** `.specs/features/unanswered-lead-alert/spec.md` 
**Status:** Ready for design

---

## Feature Boundary

Pedido do usuário: "preciso implementar alerta de lead sem resposta e resumo diário".

---

## Implementation Decisions

### Destinatários

- Pergunta: "Quem recebe o alerta de lead sem resposta e o resumo diário?" Resposta: "Loja e gestor".

### Canal

- Pergunta: "Por onde o alerta e o resumo chegam?" Resposta do usuário: "Alerta dentro da plataforma, com notificação e som. Também pedir para mostrar notificações no windows".

### Prazo

- Pergunta: "Quando um lead conta como sem resposta e dispara o alerta?" Resposta: "30 min úteis, ajustável" (conta só dentro do horário comercial da loja; padrão 30 min, ajustável por loja pelo gestor).

### O que conta

- Pergunta: "Quais mensagens sem resposta disparam o alerta?" Resposta: "Qualquer espera, só leads" (contatos da lista do painel cuja última mensagem é deles, no primeiro contato ou no meio da conversa; vendeu e não comprou ficam de fora).

### Entrega com a aba fechada

- "Só com ele aberto": notificação e som só com a aba ou o app aberto, inclusive minimizado ou em segundo plano. Sem Web Push.

### Lojas em "Desligado"

- "Sem alerta nelas": alerta só em "Só horários" e "Conteúdo"; o gestor vê um aviso de que precisa ligar o modo.

### Resumo diário

- Primeira resposta do usuário: "Acho que, na verdade, esse resumo diário já está implementado, mas com outro nome. É uma tela com gráficos e dados gerais, filtraveis por data" (a tela Resultados).
- Conteúdo marcado: "Leads e pendências, Atendimento, Vendas, Sem marcação".
- Depois de ver as lacunas: "Completar o que falta" = atalhos Hoje e Ontem, total de "não comprou" e esperas acima do prazo do alerta em Resultados. O gestor continua sem a tela. Não há resumo novo nem notificação de resumo.
- A lista de quem está sem resposta agora faz parte do alerta.

### Alerta do gestor

- "Só visual": no /admin, sem som nem notificação do Windows.

### Repetição

- "Uma vez por espera": avisa quando o prazo estoura; só avisa de novo numa nova espera, depois de uma resposta da loja.

### Dispensar

- "Botão de dispensar": "Não precisa responder" tira o lead da lista até ele mandar outra mensagem.

### Espera antiga

- "7 dias": a espera que ninguém respondeu nem dispensou sai da lista depois de 7 dias.

### Ajustes

- "Prazo: gestor; som: loja": o gestor define o prazo por loja no /admin; cada aparelho da loja liga ou desliga o som e a notificação.

### Onde a loja vê

- "No topo de Contatos": bloco "Sem resposta" acima da lista e contador no item Contatos do menu; som e notificação em qualquer página do painel.

---

## Fatos do código

- Lojas em `conversation_mode = off` não registram nada, então não há como saber se a loja respondeu.
- O `/painel` não se atualiza sozinho.
- Não existe envio de e-mail nem push; `public/sw.js` só permite instalar o painel.
- A CSP é `default-src 'self'` (`src/app.ts`).
- O modo `cloud` não grava `conversations`: o webhook só chama `handleInboundMessage` e pula as mensagens da loja (`src/services/whatsapp.ts`). Só lojas em Baileys têm o dado do alerta.
- "Limpar conversa" e "Ignorar contato" param o registro do número (`conversation_blocks`), então esses números não podem entrar no alerta.
- `contacts.status_at` guarda quando o contato foi marcado.

---

## Deferred Ideas

None
