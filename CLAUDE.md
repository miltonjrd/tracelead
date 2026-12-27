# Instruções do projeto

## Testes

- Em cada tarefa, rode só os testes que ela afeta, não a suíte inteira. Vale como gate antes do commit e substitui os níveis `quick`, `full` e `build` dos arquivos `tasks.md`.
- Afetados são os testes escritos ou alterados pela tarefa e os que exercitam o comportamento alterado. Antes de rodar, escolha arquivo por arquivo e saiba dizer o que cada um cobre da mudança.
- Não selecione por padrão de nome (`admin*`) nem por busca de palavra solta (`whatsapp`, `header`): isso vira a suíte inteira. Se a escolha passar de poucos arquivos, reveja antes de rodar.
- Arquivo de `test/`: `npx tsx --test test/<arquivo>.test.ts`.
- Arquivo de `test/web/`: `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 test/web/<arquivo>.test.ts`.
- Rode `npm run typecheck` quando a tarefa mudar código TypeScript.
- No fim do lote ou da feature também valem só os afetados. A suíte inteira (`npm test` e `npm run test:web`) roda apenas quando eu pedir.
