# Instruções do projeto

## Testes

- Em cada tarefa, rode só os testes que ela afeta, não a suíte inteira. Vale como gate antes do commit e substitui os níveis `quick`, `full` e `build` dos arquivos `tasks.md`.
- Afetados são os testes escritos ou alterados pela tarefa e os que usam o código alterado.
- Arquivo de `test/`: `npx tsx --test test/<arquivo>.test.ts`.
- Arquivo de `test/web/`: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts`.
- Rode `npm run typecheck` quando a tarefa mudar código TypeScript.
- A suíte inteira (`npm test` e `npm run test:web`) roda no fim do lote ou da feature, antes de dar o trabalho por pronto.
