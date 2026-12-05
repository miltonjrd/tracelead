# contacts-filters-in-place proofs

**HEAD**: b3e7499
**Tree**: clean
**Shell**: /bin/sh
**Result**: 16 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run web / ✔ CFP-01 AC1, AC2, AC4: datas, etapa, primeira e última página também não recarregam` | pass |
| C2 | `run web / ✔ CFP-01 AC1-3, AC5, AC7` | pass |
| C3 | `run web / ✔ CFP-01 AC1-3, AC5, AC7` | pass |
| C4 | `run web / ✔ CFP-01 AC4, AC6: paginação` | pass |
| C5 | `run web / ✔ CFP-01 AC1-3, AC5, AC7` | pass |
| C6 | `run web / ✔ CFP-01 AC6: voltar devolve` | pass |
| C7 | `run web / ✔ CFP-01 AC1-3, AC5, AC7` | pass |
| C8 | `run web / ✔ CFP-01 AC8` | pass |
| C9 | `run web / ✔ CFP-01 AC14, AC9` | pass |
| C10 | `run web / ✔ CFP-01 AC10` | pass |
| C11 | `run web / ✔ CFP-01 AC11` | pass |
| C12 | `run web / ✔ CFP-01 AC12` | pass |
| C13 | `run web / ✔ CFP-01 AC13` | pass |
| C14 | `run web / ✔ CFP-01 AC14, AC9` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run web:build` | pass |

## Output

`Run web` - exit 0

```
✔ CFP-01 AC14, AC9: skeleton no lugar da lista enquanto lê, e só a última escolha é mostrada (763.070564ms)
✔ CFP-01 AC8: a falha repete a cada 5 s, em silêncio, com skeleton, endereço e memória como estavam (776.168861ms)
✔ CFP-01 AC10: sessão que não vale mais leva a /login (739.350014ms)
✔ CFP-01 AC11: ação que termina com um filtro a caminho aparece na lista do filtro (820.414107ms)
✔ CFP-01 AC12: com a janela de venda aberta, o voltar não troca as linhas até ela fechar (787.282597ms)
✔ CFP-01 AC13: depois de filtrar, os novos são contados desde essa leitura e com esses filtros (711.656107ms)
✔ CFP-01 AC1, AC2, AC4: datas, etapa, primeira e última página também não recarregam (947.203365ms)
ℹ tests 10
ℹ suites 0
ℹ pass 10
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11125.016296
```
