# Relatório autônomo: next-admin-rest

## Feito
- Spec e tarefas aprovadas; usuário ausente a partir de 2026-12-03.
- Lote 1, T1: `src/services/adminSystemView.ts`; o Fastify desenha Exportações e Sistema a partir dele.
- Lote 1, T2: `src/services/analysisView.ts`; período e ações de opção saíram da rota.
- Lote 1, T3: `src/services/conversationScreens.ts` (lista, amostra, ficha, formulário, limpar/ignorar); `conversationsByIds` em `conversationList.ts`.
- Lote 1, T4: rotas `/internal/lojas/:id/{sistema,conversas/:c,conversas/:c/limpar|ignorar,analise,backup,gasto}`; toda resposta da API interna com `no-store`.
- Lote 1, T5: API `/admin/api/lojas/:id/{exportacoes,sistema}` e ações; regras do Next em `web/lib/adminSystem.ts`.

## Decisões e como desfazer
- Três lotes de subagentes: T1-T6, T7-T11, T12-T16.
- Cada tarefa é um commit local; desfazer com `git revert <hash>`.
- T4: o design pede os motivos de saúde no estado da conexão. Foram numa rota nova (`GET /internal/lojas/:id/sistema`, com estado, saúde e se há chave), porque um teste existente compara a resposta de `/internal/whatsapp/:id` por inteiro. Desfazer: juntar os campos naquela rota.
- T5: a build do Next estava quebrada nos commits de T3 e T4 (a view puxava o Baileys pela cadeia de imports; o gate `quick` não roda `web:build`). Corrigido no commit de T5: o que lê o arquivo de conversas ficou em `src/services/conversationContent.ts` e os rótulos em `src/views/labels.ts`.
- T5: `test/web/adminApi.test.ts` (NAD-01 AC17) usava `exportacoes` como exemplo de rota inexistente; a rota passou a existir pela spec. Troquei o exemplo por `inexistente`, com a mesma afirmação (404). Alteração de teste sem o usuário: conferir. Desfazer: voltar a linha (o teste passa a falhar).
- T5: backup ou gasto que roda e falha responde 200 com `erro` (design). O `useActions` atual só mostra `mensagem` num 200: a tela Sistema (T8) precisa mostrar o `erro`.

## Pendências
- Nada será publicado nem enviado ao remoto.

## Testes
- (preenchido por lote)
