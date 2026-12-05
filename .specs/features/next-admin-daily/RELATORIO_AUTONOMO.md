# Relatório autônomo: next-admin-daily

## Feito
- Aprovação das tarefas registrada; lote 1 (T1-T5) concluído: 248147a, e59d25d, 7faf043, fa5a016, 626df2a. Lote 2 (T6-T12) concluído: 8c70d4d, 169c165, 21ff539, 1e6e8ed, 9ba9eca, 4ae1671, 654649b; percurso em f23af95.

## Decisões e como desfazer
- Este relatório fica na pasta da feature e é versionado, para a árvore ficar limpa para as provas.
- Dois lotes de subagentes: T1-T5 e T6-T12.
- Os POSTs Desativar/Reativar continuam também no Fastify (design.md).
- Desfazer: cada tarefa é um commit local; `git revert <hash>`.

- `retomar` no worker só reabre loja ativa em modo `baileys`, como hoje.

- Loja inexistente: 404, com a lista desenhada no navegador (o HTML do servidor é só a casca).
- Loja única: o redirecionamento passou de 303 para 307.
- Mensagem de sucesso ou erro rola para a vista (não estava na spec).
- `Caddyfile.spike` mudou junto com o `Caddyfile`.
- `convButtons.test.ts` (ENC-01 AC06): o POST virou chamada direta a `ignoreContact`; a afirmação "contato desconhecido não dá erro" não existe mais (a API responde 404). Conferir.

- Verificador: 5 achados (um defeito real: datas e horas impossíveis eram gravadas por chamada direta à API), corrigidos em 21e17f5. `/admin/c/01` passou a ser loja inexistente.
- Nome de um teste ajustado para a prova C22 (c01da80).
- Telas: 14/14 iguais às capturas na rodada 1.
- Não há segundo verificador: o veredito escrito em `verification.md` continua o da rodada.

## Pendências
- A 390 px, campos de Novo cliente e Vendas se sobrepõem e passam da borda, como nas capturas. Mantido; decidir se corrige.
- Linhas `n` da spec seguem como defaults.
- `check_commit.py` avisa que `contacts-filters-in-place` está sem provas e verificador. Não mexi.
- Nada publicado nem enviado ao remoto.

## Testes
- Lote 1: só os testes afetados, todos passando (relato do subagente); typecheck limpo. 
- Lote 2, em 654649b: `npm test` 514/514, `npm run test:web` 302/302, typecheck e build limpos (relato do subagente).
- Instável: `flow.test.ts` "filtro de datas…" falhou uma vez à meia-noite de São Paulo (teste antigo, não alterado).

## Fechamento
- Em c143131: 42/42 provas (`npm test` e `npm run test:web` completos, typecheck e builds) e `validate_verification.py` com saída 0.
- Contagem do fechamento em `proofs.md`.
