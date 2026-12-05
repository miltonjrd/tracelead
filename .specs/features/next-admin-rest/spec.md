# O resto do /admin no Next Specification

**Approved**: 2026-12-03 - user: "Sim para os 4px, está aprovado"; NAR-06 AC1 em 2026-12-03 - user: "Aprovo NAR-06 AC1"

## Problem Statement

A primeira etapa levou o dia a dia do `/admin` para o Next. Exportações, Sistema, Atendimento, Conversas, ficha, Leituras e Opções ainda são HTML do Fastify, com carga completa a cada ação. Esta etapa termina o `/admin`.

## Goals

- [ ] As sete telas restantes são servidas pelo Next com o visual de hoje, salvo os consertos de largura (AD-004).
- [ ] Nessas telas, ações, filtros e paginação não recarregam a página.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| `/login`, `/senha`, `/logout` | Continuam no Fastify |
| Redesenho, filtros, números ou campos novos | Usuário: "Mesmo padrão (Recomendado)" |
| Rascunho da ficha guardado no navegador | Usuário escolheu "Avisar antes (Recomendado)" |
| Publicar na VPS | Pede o aval do usuário para essa ação |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Telas da etapa | Todas as que faltam, numa feature | Usuário: "comeca a proxima etapa, tudo junto" | y |
| Visual e uso sem recarregar | Como na etapa anterior | Usuário: "Mesmo padrão (Recomendado)" | y |
| Ficha não salva | Avisar antes de sair; paginar mensagens mantém o digitado | Usuário: "Avisar antes (Recomendado)" | y |
| Sorteio | A mesma amostra até sortear de novo | Usuário: "A mesma amostra (Recomendado)" | y |
| Largura a 390 px | Corrigir as telas novas, Novo cliente e Vendas | Usuário: "Corrigir todos (Recomendado)" | y |
| Onde a amostra vale | Voltar, "← Conversas" e recarregar a mantêm; "Filtrar", "Limpar filtros" e o item do menu mostram a lista | A amostra pertence ao endereço dela | n |
| Texto do aviso da ficha | “Sair sem salvar a ficha?” | Não existe hoje | n |
| Confirmações | "Limpar conversa", "Ignorar contato" e "Ocultar" em uso confirmam como hoje; "Desconectar" no admin segue sem confirmação | Como hoje | n |
| Skeleton e repetição | Como na etapa anterior: skeleton só em leitura, repetição a cada 5 s; ação só desabilita o controle | Mesmo padrão | y |
| Entrada no ar | Tela a tela pelo Caddy; a versão do Fastify sai no mesmo commit, e ao fim saem também os POSTs Desativar/Reativar que ficaram | Como no painel (AD-003) | n |
| Ficha a 1280 px | Corrigir a coluna lateral que passa 4 px da borda | Pergunta "Corrijo junto?": "Sim para os 4px" | y |
| Larguras | 1280 px e 390 px, as das capturas | Mesmo padrão | y |

**Open questions:** none - as linhas `n` são defaults para o usuário corrigir na aprovação.

---

## User Stories

### P1: As telas no Next ⭐ MVP

**User Story**: Como gestor, quero as telas restantes com a aparência de hoje.

**Why P1**: Base da etapa.

**Acceptance Criteria**:

1. WHEN o gestor abre Exportações em `/admin/c/:id/exportacoes` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/exportacoes-desktop.png`
2. WHEN o gestor abre Exportações em `/admin/c/:id/exportacoes` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/exportacoes-mobile.png`
3. WHEN o gestor abre Sistema em `/admin/c/:id/sistema` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/sistema-desktop.png`
4. WHEN o gestor abre Sistema em `/admin/c/:id/sistema` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/sistema-mobile.png`
5. WHEN o gestor abre Atendimento em `/admin/c/:id/atendimento` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/atendimento-desktop.png`
6. WHEN o gestor abre Atendimento em `/admin/c/:id/atendimento` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/atendimento-mobile.png`
7. WHEN o gestor abre Conversas em `/admin/c/:id/conversas` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversas-desktop.png`
8. WHEN o gestor abre Conversas em `/admin/c/:id/conversas` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversas-mobile.png`
9. WHEN o gestor abre a ficha da conversa em `/admin/c/:id/conversas/:conversa` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversa-desktop.png`
10. WHEN o gestor abre a ficha da conversa em `/admin/c/:id/conversas/:conversa` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/conversa-mobile.png`
11. WHEN o gestor abre Leituras em `/admin/c/:id/leituras` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/leituras-desktop.png`
12. WHEN o gestor abre Leituras em `/admin/c/:id/leituras` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/leituras-mobile.png`
13. WHEN o gestor abre Opções da ficha em `/admin/c/:id/leituras/opcoes` a 1280 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/opcoes-desktop.png`
14. WHEN o gestor abre Opções da ficha em `/admin/c/:id/leituras/opcoes` a 390 px THEN o Next SHALL mostrar a tela de `.specs/features/next-admin-rest/captures/opcoes-mobile.png`
15. WHILE a janela tem 390 px o Next SHALL manter campos, cartões e botões de Sistema, Conversas, ficha, Novo cliente e Vendas dentro da largura, sem sobreposição e sem rolagem horizontal da página
16. WHILE a janela tem 390 px o Next SHALL rolar uma tabela mais larga que a tela dentro do próprio quadro
17. WHILE a janela tem 1280 px o Next SHALL manter a coluna lateral da ficha dentro da largura, com margem à direita e sem rolagem horizontal da página
18. WHEN o Next serve uma dessas telas THEN o Next SHALL mostrar o menu com os mesmos itens, ordem, destinos, item marcado e contagem de "Sem resposta" de hoje
19. WHILE a loja está num modo ou estado sem dados (registro desligado, loja fora de “Conteúdo”, sem arquivo, sem execução, sem ficha, filtro vazio, WhatsApp em Cloud API) o Next SHALL mostrar os mesmos textos e quadros que o Fastify mostra hoje
20. IF quem pede uma dessas telas, a sua API, um CSV ou um áudio não tem sessão de administrador THEN o sistema SHALL recusar com o mesmo destino de hoje, sem devolver dado de loja
21. IF o endereço traz uma loja ou conversa que não existe, ou de outra loja, THEN o Next SHALL responder 404 sem devolver dado de conversa
22. The Next SHALL obter os dados e aplicar as regras dessas telas pelos serviços de `src/services`, sem repeti-las no código do Next
23. The sistema SHALL entregar texto de conversa e áudio só em respostas sem cache e nunca escrevê-los em log

**Independent Test**: Percorrer as sete telas nas duas larguras e comparar com as capturas.

---

### P1: Navegar sem recarregar ⭐ MVP

**User Story**: Como gestor, quero navegar e filtrar sem esperar a página.

**Why P1**: Pedido do usuário na etapa anterior, mantido.

**Acceptance Criteria**:

1. WHEN o gestor usa um link ou item de menu entre telas do `/admin` THEN o Next SHALL mostrar a tela sem recarregar e SHALL atualizar o endereço e o item marcado
2. WHEN o gestor usa um atalho de período, "Ver", "Filtrar", "Limpar filtros", "Sortear conversas", a paginação ou voltar e avançar THEN o Next SHALL mostrar o resultado sem recarregar e SHALL manter no endereço o que foi pedido
3. IF a data inicial vem depois da final em Atendimento ou Leituras THEN o Next SHALL mostrar “A data inicial vem depois da final. Mostrando os últimos 30 dias.” com esse período
4. WHILE uma leitura não chegou o Next SHALL mostrar um skeleton no lugar do conteúdo, mantendo o menu usável
5. IF uma leitura falha por rede ou erro do servidor THEN o Next SHALL manter o skeleton e repetir a cada 5 segundos até conseguir
6. WHEN o gestor escolhe outro destino com uma leitura pendente THEN o Next SHALL mostrar só o último
7. IF uma gravação falha por rede ou erro do servidor THEN o Next SHALL manter a tela e o digitado e mostrar “Não deu para salvar. Confira a conexão e toque de novo.” sem repetir sozinho
8. WHILE uma gravação está pendente o Next SHALL impedir um segundo envio do mesmo controle
9. IF a sessão não vale mais numa leitura ou gravação THEN o Next SHALL mandar para `/login`

**Independent Test**: Navegar e filtrar sem evento `load`; repetir com a rede desligada.

---

### P1: Exportações e Sistema ⭐ MVP

**User Story**: Como gestor, quero exportar e configurar a loja sem recarregar.

**Why P1**: Operação semanal.

**Acceptance Criteria**:

1. WHEN o gestor usa "Gerar arquivo" com conversões prontas THEN o Next SHALL gerar o CSV, atualizar contagens e lista e mostrar “Arquivo gerado. Baixe e envie no Google Ads.”
2. IF não há nada pronto quando o pedido chega THEN o Next SHALL mostrar “Não há nada pronto para exportar.” sem criar arquivo
3. WHEN o gestor usa o nome de um arquivo THEN o sistema SHALL baixar o mesmo CSV de hoje, com o mesmo nome
4. WHEN o gestor usa "Marcar importado" THEN o Next SHALL marcar o arquivo e mostrar “Arquivo marcado como importado.”
5. WHEN o gestor usa "Salvar" na análise de conversas com dados válidos THEN o Next SHALL gravar com o mesmo efeito de hoje e mostrar a mesma mensagem de sucesso, inclusive a de conteúdo apagado
6. IF a análise de conversas é recusada THEN o Next SHALL mostrar a mesma mensagem de erro de hoje, manter o digitado e gravar nada
7. WHEN o gestor usa "Salvar" na configuração do Google Ads THEN o Next SHALL gravar, esvaziar os campos secretos e mostrar “Configuração do Google Ads salva.”
8. The sistema SHALL NOT devolver ao navegador o valor de um segredo do Google Ads salvo
9. WHEN o gestor usa "Voltar ao padrão do servidor" THEN o Next SHALL remover a configuração própria e mostrar “Configuração própria removida; o cliente volta a usar o padrão do servidor.”
10. WHEN o gestor usa "Desconectar" no WhatsApp THEN o Next SHALL desconectar a loja, mostrar o estado novo e “WhatsApp desconectado.”
11. WHEN o gestor usa "Fazer backup agora" ou "Sincronizar agora" e a execução termina bem THEN o Next SHALL atualizar a tabela e mostrar “Concluído. Veja o resultado na tabela.”
12. IF a execução falha THEN o Next SHALL atualizar a tabela e mostrar “Falhou. Veja o detalhe na tabela.”
13. WHEN uma ação de Sistema termina THEN o Next SHALL manter o digitado e não salvo nos outros formulários da tela

**Independent Test**: Fazer cada ação das duas telas.

---

### P1: Conversas e ficha ⭐ MVP

**User Story**: Como gestor, quero ler conversas e preencher fichas sem perder trabalho.

**Why P1**: É onde o gestor passa mais tempo digitando.

**Acceptance Criteria**:

1. WHEN o gestor usa "Salvar ficha" com dados válidos THEN o Next SHALL gravar sem recarregar, atualizar nota e data e mostrar “Ficha salva.”
2. IF a ficha é recusada THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o preenchido e gravar nada
3. WHEN o gestor salva a ficha com um áudio tocando THEN o Next SHALL deixar o áudio continuar
4. WHEN o gestor usa o player de um áudio THEN o sistema SHALL tocar e permitir avançar o áudio, como hoje
5. WHEN o gestor usa "↑ Mensagens anteriores" ou "↓ Mensagens mais recentes" THEN o Next SHALL trocar as mensagens sem recarregar e manter o preenchido e não salvo na ficha, sem aviso
6. IF a ficha tem mudança não salva e o gestor usa um link, o menu, voltar ou avançar para sair da conversa THEN o Next SHALL perguntar “Sair sem salvar a ficha?” e só sair se confirmado
7. IF a ficha tem mudança não salva e o gestor recarrega ou fecha a aba THEN o navegador SHALL mostrar o aviso próprio de saída
8. WHEN o gestor confirma "Limpar conversa" THEN o Next SHALL apagar texto e áudios, manter a tela com o preenchido na ficha e mostrar “Conversa limpa: o texto e os áudios foram apagados e o número não será mais registrado.”
9. WHEN o gestor confirma "Ignorar contato" THEN o Next SHALL apagar a conversa, ir para Conversas sem perguntar sobre a ficha e mostrar “Contato ignorado: a conversa foi apagada e o número não será mais registrado.”
10. IF o gestor cancela "Limpar conversa" ou "Ignorar contato" THEN o Next SHALL NOT apagar nada
11. WHEN o gestor volta a Conversas de uma conversa sorteada, por voltar ou por "← Conversas", ou recarrega o sorteio, THEN o Next SHALL mostrar a mesma amostra, na mesma ordem, com a coluna Ficha atualizada
12. WHEN o gestor usa "Sortear conversas" de novo THEN o Next SHALL sortear outra amostra pelo filtro atual
13. IF uma conversa da amostra deixou de existir THEN o Next SHALL mostrar a amostra sem ela

**Independent Test**: Sortear, abrir, preencher, tentar sair, salvar e voltar.

---

### P1: Opções da ficha ⭐ MVP

**User Story**: Como gestor, quero editar as listas sem recarregar.

**Why P1**: Completa as telas de análise.

**Acceptance Criteria**:

1. WHEN o gestor usa "Adicionar" ou "Renomear" com um nome válido THEN o Next SHALL gravar sem recarregar e mostrar “Item adicionado.” ou “Item renomeado.”
2. WHEN o gestor usa "Ocultar" num item em uso THEN o Next SHALL pedir a mesma confirmação de hoje antes de ocultar
3. WHEN o gestor usa "Ocultar" ou "Mostrar de novo" e a ação vale THEN o Next SHALL atualizar a lista e mostrar “Item oculto. As fichas já feitas continuam com ele.” ou “Item de volta nas novas fichas.”
4. IF a ação numa opção é recusada THEN o Next SHALL mostrar a mesma mensagem de hoje, manter o digitado e gravar nada
5. WHEN uma ação de opção termina THEN o Next SHALL manter o digitado e não salvo nos outros campos

**Independent Test**: Adicionar, renomear, ocultar e mostrar.

---

### P1: Digitar enquanto grava

> Acrescentada na passada de correção (achado do Verifier, defeito sem critério). O usuário não a aprovou.

**User Story**: Como gestor, quero que o que digito enquanto uma gravação não terminou não se perca.

**Why P1**: Perda de trabalho.

**Acceptance Criteria**:

1. WHEN uma gravação de Sistema (configuração do Google Ads ou análise de conversas) ou de Opções da ficha termina THEN o Next SHALL manter o que foi digitado depois do envio no mesmo formulário

**Independent Test**: Salvar com a rede lenta e digitar antes da resposta.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| -------------- | ----- | ----- | ------ |
| NAR-01 | P1: As telas no Next | Execute | Verified |
| NAR-02 | P1: Navegar sem recarregar | Execute | Verified |
| NAR-03 | P1: Exportações e Sistema | Execute | Verified |
| NAR-04 | P1: Conversas e ficha | Execute | Verified |
| NAR-05 | P1: Opções da ficha | Execute | Verified |
| NAR-06 | P1: Digitar enquanto grava | Execute | Verified |

## Differences from the source

| Source shows | Product shows | Confirmed |
| ------------ | ------------- | --------- |
| A 390 px, campos de Sistema e Conversas sobrepostos e passando da borda, e cartões da ficha encostados na borda direita | Tudo dentro da largura da tela | y - AD-004 |
| A 1280 px, a coluna lateral da ficha passando 4 px da borda, com os cartões encostados à direita | A coluna dentro da largura, com margem | y - AD-004 |
| A 1280 px, campos de Sistema e Conversas sobrepostos e passando da borda do cartão | Campos separados e dentro do cartão | y - AD-005 |

## Sources

- ![exportacoes-desktop](captures/exportacoes-desktop.png) - binding - Exportações em `/admin/c/:id/exportacoes`, 1280 px
- ![exportacoes-mobile](captures/exportacoes-mobile.png) - binding - Exportações em `/admin/c/:id/exportacoes`, 390 px
- ![sistema-desktop](captures/sistema-desktop.png) - binding - Sistema em `/admin/c/:id/sistema`, 1280 px
- ![sistema-mobile](captures/sistema-mobile.png) - binding - Sistema em `/admin/c/:id/sistema`, 390 px
- ![atendimento-desktop](captures/atendimento-desktop.png) - binding - Atendimento em `/admin/c/:id/atendimento`, 1280 px
- ![atendimento-mobile](captures/atendimento-mobile.png) - binding - Atendimento em `/admin/c/:id/atendimento`, 390 px
- ![conversas-desktop](captures/conversas-desktop.png) - binding - Conversas em `/admin/c/:id/conversas`, 1280 px
- ![conversas-mobile](captures/conversas-mobile.png) - binding - Conversas em `/admin/c/:id/conversas`, 390 px
- ![conversa-desktop](captures/conversa-desktop.png) - binding - a ficha da conversa em `/admin/c/:id/conversas/:conversa`, 1280 px
- ![conversa-mobile](captures/conversa-mobile.png) - binding - a ficha da conversa em `/admin/c/:id/conversas/:conversa`, 390 px
- ![leituras-desktop](captures/leituras-desktop.png) - binding - Leituras em `/admin/c/:id/leituras`, 1280 px
- ![leituras-mobile](captures/leituras-mobile.png) - binding - Leituras em `/admin/c/:id/leituras`, 390 px
- ![opcoes-desktop](captures/opcoes-desktop.png) - binding - Opções da ficha em `/admin/c/:id/leituras/opcoes`, 1280 px
- ![opcoes-mobile](captures/opcoes-mobile.png) - binding - Opções da ficha em `/admin/c/:id/leituras/opcoes`, 390 px
- As capturas são das telas atuais do Fastify, com dados de exemplo; nomes, números e datas não são requisitos

## Success Criteria

- [ ] As sete telas iguais às capturas, salvo AD-004
- [ ] Nenhum evento `load` ao navegar ou agir no `/admin`
