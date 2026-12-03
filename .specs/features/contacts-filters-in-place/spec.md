# Filtros de Contatos sem recarregar Specification

**Approved**: 2026-12-02 - user: "2. coloca indicador de carregamento. skeleton / atualiza a spec e pode implementar"

## Problem Statement

Em `/painel`, busca, filtros, atalhos de período, paginação e "Por página" são um formulário GET e links: cada toque carrega a página inteira. Marcar contatos, Resultados e Funil já atualizam no lugar.

## Goals

- [ ] Nenhum controle de filtro ou de paginação de Contatos recarrega a página.
- [ ] Endereço, voltar/avançar e memória dos filtros continuam descrevendo o que está na tela.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Filtrar enquanto se digita ou ao escolher a data | Hoje busca e datas valem no Enter ou no botão; o pedido é não recarregar |
| Filtros novos ou mudança de visual | O pedido não inclui |
| Menu entre telas | Continua como está |
| Publicar na VPS | Pede o aval do usuário para essa ação |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Falha na leitura | Repete em silêncio | Usuário: "na falha, deve repetir em silencio." | y |
| Intervalo da repetição | 5 segundos, sem limite | O mesmo de Resultados | n |
| Enquanto a leitura não chega | Skeleton no lugar da lista, de Marcados, das contagens e da paginação; os filtros ficam usáveis | Usuário: "coloca indicador de carregamento. skeleton" | y |
| Skeleton durante a repetição | Continua até a leitura chegar, sem mensagem | A leitura ainda está em andamento; mostrar a lista antiga com outro filtro nos campos enganaria | n |
| "N novos contatos" e releitura depois de uma ação | Sem skeleton, como hoje | Não são troca de filtro | n |
| Histórico | Cada filtro ou página mostrada é uma entrada, como hoje; escolher o que já está no endereço não cria outra | Hoje cada um é um endereço no histórico | n |
| Troca de página e "Por página" | A tela volta ao topo | É o que a carga completa faz hoje; a paginação fica abaixo da lista | n |
| Chip e aviso do WhatsApp, data do cabeçalho | Deixam de ser relidos a cada filtro; valem até a próxima carga da página (F5 ou menu) | Reler pede consultar o worker a cada toque | n |
| Sem JavaScript | O formulário e os links continuam funcionando com carga completa | Já é assim e não custa código | n |

**Open questions:** none - as linhas `n` são defaults para o usuário corrigir na aprovação.

---

## User Stories

### P1: Filtrar no lugar ⭐ MVP

**User Story**: Como loja, quero filtrar e paginar Contatos sem a página recarregar.

**Why P1**: Pedido do usuário.

**Acceptance Criteria**:

1. WHEN a loja envia a busca ou as datas por Enter ou pelo botão "Pesquisar" THEN o Next SHALL mostrar a página 1 com os filtros do formulário sem recarregar a página
2. WHEN a loja escolhe uma origem ou uma etapa THEN o Next SHALL mostrar a página 1 com os filtros do formulário sem recarregar a página
3. WHEN a loja usa Hoje, Ontem, 7 dias, 30 dias, "Voltar para hoje" ou "Limpar" THEN o Next SHALL atualizar lista, Marcados, contagens, atalho marcado e campos do formulário sem recarregar a página
4. WHEN a loja usa primeira, anterior, próxima ou última página, ou escolhe "Por página" THEN o Next SHALL mostrar a página pedida sem recarregar e SHALL voltar ao topo da tela
5. WHEN uma leitura é mostrada THEN o Next SHALL pôr no endereço os filtros e a página dessa leitura
6. WHEN a loja usa o voltar ou o avançar do navegador THEN o Next SHALL mostrar a lista e os campos do endereço sem recarregar a página
7. WHEN uma leitura é mostrada THEN o Next SHALL guardar os filtros dela no cookie da loja, e "Limpar" SHALL esquecer os guardados
8. IF a leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton, o endereço e os filtros guardados, sem mensagem, e SHALL repetir a leitura a cada 5 segundos até conseguir
9. WHEN a loja escolhe outro filtro ou página enquanto uma leitura está pendente ou falhando THEN o Next SHALL abandonar a anterior e mostrar só a última escolhida
10. IF a sessão não vale mais na leitura THEN o Next SHALL mandar para `/login`
11. WHEN uma ação sobre um contato termina enquanto uma leitura de filtro está pendente THEN o Next SHALL mostrar a lista do filtro escolhido já com o resultado da ação
12. WHILE a janela "Registrar venda" ou "Alterar origem" está aberta THEN o Next SHALL NOT trocar as linhas da lista
13. WHEN um filtro é mostrado THEN o Next SHALL contar os contatos novos a partir dessa leitura e com esses filtros
14. WHILE uma leitura de filtro ou de página não chegou o Next SHALL mostrar um skeleton no lugar da lista, de Marcados, das contagens e da paginação

**Independent Test**: Filtrar, paginar e voltar pelo navegador sem a página recarregar; repetir com a rede desligada e religar.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| CFP-01 | P1: Filtrar no lugar | Execute | Implementing |

## Sources

- Usuário: "faça isso. na falha, deve repetir em silencio." - aceita a proposta de atualizar só a lista, com endereço, voltar/avançar, memória e abandono da leitura anterior

## Success Criteria

- [ ] Nenhum evento `load` ao filtrar ou paginar

## Checks

**Build**: `npm run typecheck; npm run web:build`
**Run web**: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/inPlace.test.ts`

**C1** - WHEN a loja envia a busca ou as datas por Enter ou pelo botão "Pesquisar" THEN o Next SHALL mostrar a página 1 com os filtros do formulário sem recarregar a página (CFP-01, AC 1)
Proof: run web | ✔ CFP-01 AC1, AC2, AC4: datas, etapa, primeira e última página também não recarregam

**C2** - WHEN a loja escolhe uma origem ou uma etapa THEN o Next SHALL mostrar a página 1 com os filtros do formulário sem recarregar a página (CFP-01, AC 2)
Proof: run web | ✔ CFP-01 AC1-3, AC5, AC7

**C3** - WHEN a loja usa Hoje, Ontem, 7 dias, 30 dias, "Voltar para hoje" ou "Limpar" THEN o Next SHALL atualizar lista, Marcados, contagens, atalho marcado e campos do formulário sem recarregar a página (CFP-01, AC 3)
Proof: run web | ✔ CFP-01 AC1-3, AC5, AC7

**C4** - WHEN a loja usa primeira, anterior, próxima ou última página, ou escolhe "Por página" THEN o Next SHALL mostrar a página pedida sem recarregar e SHALL voltar ao topo da tela (CFP-01, AC 4)
Proof: run web | ✔ CFP-01 AC4, AC6: paginação

**C5** - WHEN uma leitura é mostrada THEN o Next SHALL pôr no endereço os filtros e a página dessa leitura (CFP-01, AC 5)
Proof: run web | ✔ CFP-01 AC1-3, AC5, AC7

**C6** - WHEN a loja usa o voltar ou o avançar do navegador THEN o Next SHALL mostrar a lista e os campos do endereço sem recarregar a página (CFP-01, AC 6)
Proof: run web | ✔ CFP-01 AC6: voltar devolve

**C7** - WHEN uma leitura é mostrada THEN o Next SHALL guardar os filtros dela no cookie da loja, e "Limpar" SHALL esquecer os guardados (CFP-01, AC 7)
Proof: run web | ✔ CFP-01 AC1-3, AC5, AC7

**C8** - IF a leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton, o endereço e os filtros guardados, sem mensagem, e SHALL repetir a leitura a cada 5 segundos até conseguir (CFP-01, AC 8)
Proof: run web | ✔ CFP-01 AC8

**C9** - WHEN a loja escolhe outro filtro ou página enquanto uma leitura está pendente ou falhando THEN o Next SHALL abandonar a anterior e mostrar só a última escolhida (CFP-01, AC 9)
Proof: run web | ✔ CFP-01 AC14, AC9

**C10** - IF a sessão não vale mais na leitura THEN o Next SHALL mandar para `/login` (CFP-01, AC 10)
Proof: run web | ✔ CFP-01 AC10

**C11** - WHEN uma ação sobre um contato termina enquanto uma leitura de filtro está pendente THEN o Next SHALL mostrar a lista do filtro escolhido já com o resultado da ação (CFP-01, AC 11)
Proof: run web | ✔ CFP-01 AC11

**C12** - WHILE a janela "Registrar venda" ou "Alterar origem" está aberta THEN o Next SHALL NOT trocar as linhas da lista (CFP-01, AC 12)
Proof: run web | ✔ CFP-01 AC12

**C13** - WHEN um filtro é mostrado THEN o Next SHALL contar os contatos novos a partir dessa leitura e com esses filtros (CFP-01, AC 13)
Proof: run web | ✔ CFP-01 AC13

**C14** - WHILE uma leitura de filtro ou de página não chegou o Next SHALL mostrar um skeleton no lugar da lista, de Marcados, das contagens e da paginação (CFP-01, AC 14)
Proof: run web | ✔ CFP-01 AC14, AC9

## Handoff

**Walked:** 2026-12-02, no compose do spike (loja / Loja Demo), 1280 px: escolher a origem "Google Maps" mostrou o skeleton no lugar da lista, depois a lista filtrada, com o endereço atualizado e sem recarregar. 16 provas, 500 testes de `npm test` e 235 de `npm run test:web` verdes em b3e7499.
**Pending:** Verifier (author ≠ verifier) não rodou; `validate_verification.py` ainda não passa.
