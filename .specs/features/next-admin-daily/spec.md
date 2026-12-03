# Dia a dia do /admin no Next Specification

**Approved**: 2026-12-02 - user: "aprovo a next-admin-daily"

## Problem Statement

O painel da loja está no Next (AD-003). O `/admin` continua em HTML do Fastify, e cada ação e filtro recarrega a página. Esta é a primeira etapa da migração do `/admin`.

## Goals

- [ ] Menu, lista de lojas, nova loja, relatório, Contatos, Vendas e Sem resposta são servidos pelo Next com o visual de hoje.
- [ ] Nessas telas, ações, filtros e navegação entre semanas não recarregam a página.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Exportações e Sistema | Etapa seguinte; usuário: "Dia a dia (Recomendado)" |
| Atendimento, Conversas, ficha, Leituras e opções | Etapa seguinte; idem |
| `/login`, `/senha`, `/logout` | Continuam no Fastify |
| Redesenho, filtros ou campos novos | Usuário: "Igual ao atual (Recomendado)" |
| Publicar na VPS | Pede o aval do usuário para essa ação |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Telas da etapa | Dia a dia | Usuário: "Dia a dia (Recomendado)" | y |
| Visual | Igual ao atual, pelas capturas | Usuário: "Igual ao atual (Recomendado)" | y |
| Sem recarregar | Ações, filtros, abas e paginação; skeleton nas leituras; falha de leitura repete em silêncio | Usuário: "Tudo (Recomendado)" | y |
| Entrada no ar | Tela a tela pelo Caddy; a versão do Fastify sai no mesmo commit | Como no painel (AD-003) | n |
| Menu para telas não migradas | Atendimento, Conversas, Leituras, Exportações e Sistema abrem no Fastify, com carga completa | Ainda não migradas | n |
| Intervalo da repetição | 5 segundos, sem limite | O mesmo de Resultados e Contatos | n |
| Skeleton | Só nas leituras de troca de tela, filtro ou semana; ação não mostra skeleton, só desabilita o controle até a resposta | Evita a lista sumir a cada "Salvar" | n |
| Falha de uma ação (gravação) | A tela fica como estava e mostra “Não deu para salvar. Confira a conexão e toque de novo.”; não repete sozinha | A repetição silenciosa pedida é de leitura; repetir gravação pode duplicar | n |
| Confirmações | "Ignorar contato" e "Excluir" venda mantêm a confirmação do navegador; "Desativar" segue sem confirmação | Como hoje | n |
| Senha da loja criada | Aparece uma vez; voltar, recarregar ou sair não a mostra de novo | Como hoje | n |

**Open questions:** none - as linhas `n` são defaults para o usuário corrigir na aprovação.

---

## User Stories

### P1: As telas no Next ⭐ MVP

**User Story**: Como gestor, quero as telas do dia a dia com a mesma aparência de hoje.

**Why P1**: Base da etapa.

**Acceptance Criteria**:

1. WHEN o gestor abre a lista de lojas em `/admin?todos=1` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/lojas-desktop.png`
2. WHEN o gestor abre a lista de lojas em `/admin?todos=1` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/lojas-mobile.png`
3. WHEN o gestor abre o formulário em `/admin/novo` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/novo-desktop.png`
4. WHEN o gestor abre o formulário em `/admin/novo` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/novo-mobile.png`
5. WHEN o gestor abre o resultado de "Criar cliente" com usuário preenchido a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/criado-desktop.png`
6. WHEN o gestor abre o resultado de "Criar cliente" com usuário preenchido a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/criado-mobile.png`
7. WHEN o gestor abre o relatório em `/admin/c/:id` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/relatorio-desktop.png`
8. WHEN o gestor abre o relatório em `/admin/c/:id` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/relatorio-mobile.png`
9. WHEN o gestor abre os contatos em `/admin/c/:id/contatos` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/contatos-desktop.png`
10. WHEN o gestor abre os contatos em `/admin/c/:id/contatos` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/contatos-mobile.png`
11. WHEN o gestor abre as vendas em `/admin/c/:id/vendas` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/vendas-desktop.png`
12. WHEN o gestor abre as vendas em `/admin/c/:id/vendas` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/vendas-mobile.png`
13. WHEN o gestor abre a página `/admin/sem-resposta` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/sem-resposta-desktop.png`
14. WHEN o gestor abre a página `/admin/sem-resposta` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-daily/captures/sem-resposta-mobile.png`
15. WHEN o Next serve uma dessas telas THEN o Next SHALL mostrar o menu com os mesmos itens, ordem, destinos, item marcado e contagem de "Sem resposta" de hoje
16. IF quem pede uma dessas telas ou a sua API não tem sessão de administrador THEN o sistema SHALL recusar com o mesmo destino de hoje, sem devolver dado de loja
17. IF o endereço traz uma loja que não existe THEN o Next SHALL responder 404 com a lista de clientes
18. WHEN existe uma só loja e o gestor abre `/admin` sem `todos` THEN o Next SHALL redirecionar para o relatório dela
19. The Next SHALL obter lojas, relatório, contatos, vendas e esperas pelas regras de `src/services`, sem repeti-las no código do Next

**Independent Test**: Percorrer as sete telas nas duas larguras e comparar com as capturas.

---

### P1: Usar sem recarregar ⭐ MVP

**User Story**: Como gestor, quero agir e navegar sem esperar a página recarregar.

**Why P1**: Pedido do usuário.

**Acceptance Criteria**:

1. WHEN o gestor usa um link entre telas migradas THEN o Next SHALL mostrar a tela sem recarregar e SHALL atualizar o endereço e o item marcado do menu
2. WHEN o gestor usa "← Anterior" ou "Próxima →" no relatório THEN o Next SHALL mostrar a semana sem recarregar e SHALL pôr `semana` no endereço
3. WHEN o gestor usa "Sem origem" ou "Todos (60 dias)" THEN o Next SHALL mostrar a lista sem recarregar e SHALL pôr `filtro` no endereço
4. WHEN o gestor usa voltar ou avançar THEN o Next SHALL mostrar a tela do endereço sem recarregar
5. WHILE uma leitura de tela, filtro ou semana não chegou o Next SHALL mostrar um skeleton no lugar do conteúdo, mantendo o menu usável
6. IF uma leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton, sem mensagem, e SHALL repetir a cada 5 segundos até conseguir
7. WHEN o gestor escolhe outro destino enquanto uma leitura está pendente THEN o Next SHALL abandonar a anterior e mostrar só o último
8. WHEN o gestor usa "Salvar" na origem de um contato THEN o Next SHALL gravar, reler a lista do filtro atual e mostrar “Origem atualizada.”
9. WHEN o gestor confirma "Ignorar contato" THEN o Next SHALL apagar o registrado da conversa, como hoje, e mostrar “Contato ignorado: a conversa foi apagada e o número não será mais registrado.”
10. WHEN o gestor usa "Salvar" numa venda com dados válidos THEN o Next SHALL gravar e mostrar “Venda atualizada.”
11. IF o valor, a data, a hora ou a regra da venda é inválida THEN o Next SHALL mostrar a mesma mensagem de erro de hoje, manter o digitado e gravar nada
12. WHEN o gestor confirma "Excluir" uma venda THEN o Next SHALL excluí-la, tirá-la da lista e mostrar “Venda excluída.”
13. WHEN o gestor usa "Desativar" ou "Reativar" THEN o Next SHALL mudar a loja, com o mesmo efeito de hoje sobre acessos, rastreio e conexão do WhatsApp, e atualizar a lista
14. IF o worker não responde ao desativar ou reativar THEN o Next SHALL mostrar a mensagem de falha de gravação e a lista SHALL mostrar o estado gravado
15. WHEN o gestor usa "Criar cliente" com dados válidos THEN o Next SHALL criar a loja e, com usuário, mostrar uma única vez a senha provisória, em resposta sem cache
16. IF o nome falta, o usuário já existe ou um campo é recusado THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o digitado e criar nada
17. IF uma gravação falha por rede ou erro do servidor THEN o Next SHALL manter a tela e mostrar “Não deu para salvar. Confira a conexão e toque de novo.”
18. WHILE uma gravação está pendente o Next SHALL impedir um segundo envio do mesmo controle
19. IF a sessão não vale mais numa leitura ou gravação THEN o Next SHALL mandar para `/login`
20. WHILE a página "Sem resposta" ou o menu está aberto o Next SHALL atualizar a lista e a contagem no mesmo intervalo de hoje, sem som

**Independent Test**: Fazer cada ação e troca de tela sem a página recarregar; repetir com a rede desligada.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NAD-01 | P1: As telas no Next | Tasks | In Progress |
| NAD-02 | P1: Usar sem recarregar | Tasks | In Progress |

## Differences from the source

None - the product matches the source

## Sources

- ![lojas-desktop](captures/lojas-desktop.png) - binding - a lista de lojas em `/admin?todos=1`, 1280 px
- ![lojas-mobile](captures/lojas-mobile.png) - binding - a lista de lojas em `/admin?todos=1`, 390 px
- ![novo-desktop](captures/novo-desktop.png) - binding - o formulário em `/admin/novo`, 1280 px
- ![novo-mobile](captures/novo-mobile.png) - binding - o formulário em `/admin/novo`, 390 px
- ![criado-desktop](captures/criado-desktop.png) - binding - o resultado de "Criar cliente" com usuário preenchido, 1280 px
- ![criado-mobile](captures/criado-mobile.png) - binding - o resultado de "Criar cliente" com usuário preenchido, 390 px
- ![relatorio-desktop](captures/relatorio-desktop.png) - binding - o relatório em `/admin/c/:id`, 1280 px
- ![relatorio-mobile](captures/relatorio-mobile.png) - binding - o relatório em `/admin/c/:id`, 390 px
- ![contatos-desktop](captures/contatos-desktop.png) - binding - os contatos em `/admin/c/:id/contatos`, 1280 px
- ![contatos-mobile](captures/contatos-mobile.png) - binding - os contatos em `/admin/c/:id/contatos`, 390 px
- ![vendas-desktop](captures/vendas-desktop.png) - binding - as vendas em `/admin/c/:id/vendas`, 1280 px
- ![vendas-mobile](captures/vendas-mobile.png) - binding - as vendas em `/admin/c/:id/vendas`, 390 px
- ![sem-resposta-desktop](captures/sem-resposta-desktop.png) - binding - a página `/admin/sem-resposta`, 1280 px
- ![sem-resposta-mobile](captures/sem-resposta-mobile.png) - binding - a página `/admin/sem-resposta`, 390 px

## Success Criteria

- [ ] As sete telas iguais às capturas
- [ ] Nenhum evento `load` ao navegar ou agir entre telas migradas
