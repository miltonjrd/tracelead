# Relatório autônomo (2026-12-03)

## Feito
- `e8c5af3`: commit do trabalho que estava pendente (navegação sem recarregar e gráfico de Resultados).
- `583713a`: correção de dois testes. O código do produto não mudou.
  - NAR-01 AC18 dependia do horário: a loja do teste não tinha expediente. Agora usa 24 h.
  - NAR-02 AC5 media intervalo com Date.now() (7453 ms, limite 7000). Agora usa performance.now(); o limite é o mesmo. A causa (salto do relógio do WSL2) é provável, não reproduzida.
- Quatro falhas de navegação da rodada anterior não se repetiram. Hipótese não confirmada: outra execução refez o build do Next durante os testes.

## Testes
- npm run typecheck: ok.
- npm test: 535/535.
- npm run test:web: 449/450 (14 min), antes da correção do NAR-02 AC5.
- Depois dela: test/web/adminExports.test.ts 16/16, três vezes. A suíte web inteira não foi repetida.

## Decisões
- Commits locais, porque você já tinha pedido o commit. Este relatório ficou fora deles.

## Como desfazer
- Só as correções de teste: git revert 583713a
- Os dois commits, mantendo os arquivos: git reset --soft HEAD~2

## Pendências
- Push, PR, merge na master e deploy na VPS (README, "Primeira publicação com o Next").
- contacts-filters-in-place sem verification.md.
- .specs/STATE.md (Handoff) está desatualizado.
- test/web/results.test.ts:269 também registra horários com Date.now(); passou, não alterei.
- Não rodar duas execuções de test:web ao mesmo tempo: usam o mesmo build.
