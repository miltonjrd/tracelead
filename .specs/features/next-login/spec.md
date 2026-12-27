# Login e senha no Next.js Specification

**Approved**: 2026-12-26 - user: "sim"

## Problem Statement

As telas do `/painel` e do `/admin` já são servidas pelo Next; `/login` e `/senha` continuam em HTML montado pelo Fastify. Esta etapa leva as duas ao Next, com o visual de hoje, e remove o HTML e o HTMX que ficam sem uso.

## Goals

- [ ] `/login` e `/senha` servidas pelo Next, iguais às capturas em 1280 e 390 px
- [ ] Nenhum HTMX no repositório; o único HTML do Fastify é a página mínima de erro

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Sessão, hash de senha, cookie, regras de troca de senha | A etapa troca a tela, não a autenticação |
| Rastreio (`/click`, `/webhook`, `/health`, `/t.js`), downloads, áudio, worker | Não são telas |
| Mover os arquivos estáticos para o Next | O Fastify continua servindo `public/` |
| Publicar em produção | Só com o aval do usuário |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Limpeza do código antigo | Entra nesta etapa | Usuário: "Converter e limpar tudo" | y |
| Campos depois de um erro | Mantêm o digitado | Usuário: "Manter o digitado" | y |
| Envio do formulário | Sem recarregar a página; depois do sucesso, abre o destino | Mesmo padrão das etapas anteriores | n |
| Limite de 10 tentativas por minuto | Continua; a tela passa a mostrar "Muitas tentativas. Aguarde um minuto e tente de novo." | Hoje o navegador mostra um JSON cru | n |
| Falha de rede ou do servidor | "Não deu para enviar. Confira a conexão e tente de novo." | Hoje o navegador mostra a própria página de erro | n |
| Onde a autenticação roda | O Fastify continua conferindo senha, limite, origem e cookie; o Next desenha as telas | Não duplica a regra de segurança | n |

**Open questions:** none - all resolved or logged above.

---

## User Stories

### P1: Entrar e trocar a senha no Next ⭐ MVP

**User Story**: Como usuário do painel ou do admin, quero entrar e trocar minha senha nas telas novas.

**Why P1**: São as duas telas que faltam.

**Acceptance Criteria**:

1. WHEN alguém sem sessão abre `/login` THEN o Next SHALL mostrar a tela de `.specs/features/next-login/captures/login-desktop.png` a 1280 px e de `.specs/features/next-login/captures/login-mobile.png` a 390 px, com o foco em "Usuário"
2. WHEN alguém com sessão abre `/login` THEN o sistema SHALL redirecionar para `/admin` se for administrador e para `/painel` se for loja
3. WHEN o usuário usa "Entrar" com dados certos THEN o sistema SHALL criar a sessão e abrir `/senha` no primeiro acesso, `/admin` para administrador e `/painel` para loja
4. IF o usuário ou a senha não conferem THEN o Next SHALL mostrar a tela de `.specs/features/next-login/captures/login-erro-desktop.png` a 1280 px e de `.specs/features/next-login/captures/login-erro-mobile.png` a 390 px, mantendo o digitado
5. IF alguém sem sessão abre `/senha` THEN o sistema SHALL redirecionar para `/login`
6. WHEN um usuário que já trocou a senha abre `/senha` THEN o Next SHALL mostrar a tela de `.specs/features/next-login/captures/senha-desktop.png` a 1280 px e de `.specs/features/next-login/captures/senha-mobile.png` a 390 px
7. WHILE o usuário está no primeiro acesso o Next SHALL mostrar em `/senha` a tela de `.specs/features/next-login/captures/senha-primeiro-acesso-desktop.png` a 1280 px e de `.specs/features/next-login/captures/senha-primeiro-acesso-mobile.png` a 390 px, sem "Cancelar"
8. WHEN o usuário usa "Cancelar" em `/senha` THEN o sistema SHALL abrir `/admin` se for administrador e `/painel` se for loja
9. WHEN o usuário usa "Salvar senha" com dados válidos THEN o sistema SHALL trocar a senha com o mesmo efeito de hoje nas sessões e abrir `/admin` ou `/painel` conforme o papel
10. IF a troca de senha é recusada THEN o Next SHALL mostrar a mesma mensagem de erro de hoje, no lugar que mostram `.specs/features/next-login/captures/senha-erro-desktop.png` e `.specs/features/next-login/captures/senha-erro-mobile.png`, mantendo o digitado
11. IF passam de 10 envios em um minuto em "Entrar" ou em "Salvar senha" THEN o Next SHALL mostrar “Muitas tentativas. Aguarde um minuto e tente de novo.” mantendo o digitado
12. IF o envio falha por rede ou erro do servidor THEN o Next SHALL mostrar “Não deu para enviar. Confira a conexão e tente de novo.” sem repetir sozinho
13. WHILE um envio está pendente o Next SHALL impedir um segundo envio do mesmo formulário
14. IF um envio de senha vem de outra origem THEN o sistema SHALL responder 403 sem trocar a senha
15. The Next SHALL servir `/login` e `/senha` com os mesmos cabeçalhos de segurança das outras telas do Next, sem violação de CSP no navegador
16. WHEN o navegador abre `/login` ou `/senha` THEN o Next SHALL registrar o `sw.js` e declarar o manifesto
17. The sistema SHALL encaminhar `/login` e `/senha` pelos dois Caddyfiles de modo que a tela venha do Next, diferenciando maiúsculas

**Independent Test**: Entrar como loja, como administrador e no primeiro acesso; errar a senha; comparar com as capturas nas duas larguras.

---

### P1: Remover o HTML antigo ⭐ MVP

**User Story**: Como quem mantém o código, quero uma só implementação de cada tela.

**Why P1**: Pedido do usuário: "Converter e limpar tudo".

**Acceptance Criteria**:

1. The repositório SHALL não conter o `htmx.org`, o `src/views/layout.ts`, os fragmentos HTML de alerta, o `public/app.js` nem o `public/alerts.js`
2. WHEN os alertas de lead sem resposta são lidos ou um é dispensado THEN o sistema SHALL responder aos pedidos JSON do Next como responde hoje
3. IF uma rota do Fastify sob `/painel` ou `/admin` falha THEN o sistema SHALL responder com o mesmo status de hoje e uma página mínima com “Algo deu errado” e “Tente de novo. Se continuar, avise o gestor.”, sem menu nem script
4. The testes SHALL continuar provando no código do Next cada comportamento de alerta, login e senha que hoje provam no código removido

**Independent Test**: `npm test` e `npm run test:web` verdes; busca por "htmx" sem resultado em `src/`, `public/`, `web/` e `package.json`.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NLG-01 | P1: Entrar e trocar a senha | Tasks | Pending |
| NLG-02 | P1: Remover o HTML antigo | Tasks | Pending |

---

## Differences from the source

| Source shows | Product shows | Confirmed |
| ------------ | ------------- | --------- |
| Campos vazios depois de um erro, em `login-erro-*` e `senha-erro-*` | Os campos mantêm o digitado | y - AD-006 |

## Sources

- Conversa de 2026-12-26 - "são poucas telas html, converta elas também"
- ![login-desktop](captures/login-desktop.png) - binding - tela de entrada a 1280 px
- ![login-mobile](captures/login-mobile.png) - binding - tela de entrada a 390 px
- ![login-erro-desktop](captures/login-erro-desktop.png) - binding - entrada recusada a 1280 px
- ![login-erro-mobile](captures/login-erro-mobile.png) - binding - entrada recusada a 390 px
- ![senha-desktop](captures/senha-desktop.png) - binding - troca de senha a 1280 px
- ![senha-mobile](captures/senha-mobile.png) - binding - troca de senha a 390 px
- ![senha-erro-desktop](captures/senha-erro-desktop.png) - binding - troca recusada a 1280 px
- ![senha-erro-mobile](captures/senha-erro-mobile.png) - binding - troca recusada a 390 px
- ![senha-primeiro-acesso-desktop](captures/senha-primeiro-acesso-desktop.png) - binding - primeiro acesso a 1280 px
- ![senha-primeiro-acesso-mobile](captures/senha-primeiro-acesso-mobile.png) - binding - primeiro acesso a 390 px

---

## Success Criteria

- [ ] As dez capturas conferem com as telas do Next
- [ ] Nenhum caminho do sistema entrega HTML do Fastify além da página de erro
