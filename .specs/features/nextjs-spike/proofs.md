# nextjs-spike proofs

**HEAD**: 8900e2a
**Tree**: clean
**Shell**: /bin/sh
**Result**: 36 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run web / ✔ C1:` | pass |
| C2 | `run web / ✔ C2:` | pass |
| C3 | `run web / ✔ C3:` | pass |
| C4 | `npm test && npm run typecheck && npm run build` | pass |
| C5 | `run web / ✔ C5:` | pass |
| C6 | `run web / ✔ C6:` | pass |
| C7 | `run web / ✔ C7:` | pass |
| C8 | `run web / ✔ C8:` | pass |
| C9 | `run web / ✔ C9:` | pass |
| C10 | `run web / ✔ C10:` | pass |
| C11 | `run web / ✔ C11:` | pass |
| C12 | `run web / ✔ C12:` | pass |
| C13 | `run web / ✔ C13:` | pass |
| C14 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C15 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C16 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C17 | `run web / ✔ C17:` | pass |
| C18 | `run web / ✔ C18:` | pass |
| C19 | `run web / ✔ C19:` | pass |
| C20 | `run web / ✔ C20:` | pass |
| C21 | `run unit / ✔ C21:` | pass |
| C22 | `run unit / ✔ C22:` | pass |
| C23 | `run web / ✔ C23:` | pass |
| C24 | `run web / ✔ C24:` | pass |
| C25 | `run web / ✔ C25:` | pass |
| C26 | `run web / ✔ C26:` | pass |
| C27 | `run web / ✔ C27:` | pass |
| C28 | `run web / ✔ C28:` | pass |
| C29 | `run web / ✔ C29:` | pass |
| C30 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C31 | `run web / ✔ C31:` | pass |
| C32 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C33 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |
| Build | `npm run web:build --if-present` | pass |

## Output

`Run web` - exit 0

```
✔ a tela só consulta de novo com a conexão em andamento, e o QR não vai no modelo (1.211071ms)
API interna do WhatsApp não respondeu
✔ cliente da API interna desiste em 3 segundos (3022.175556ms)
API interna do WhatsApp não respondeu
API interna do WhatsApp não respondeu
✔ cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível (75.542409ms)
✔ cliente da API interna manda o comando com o token e devolve estado ou limite (18.90339ms)
ℹ tests 29
ℹ suites 0
ℹ pass 29
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 93988.90067
```

`Run unit` - exit 0

```
✔ registra abertura e fechamento com o código e o tempo de silêncio (14.522785ms)
✔ reinício acima do limite reabre só até o limite (20.909549ms)
✔ watchdog reabre sessão conectada que ficou muda por horas (17.490348ms)
✔ watchdog não mexe em sessão que recebeu mensagem recentemente (12.073331ms)
✔ watchdog reabre conexão travada em conectando (16.91731ms)
✔ avisa quando os pendentes não chegam em 45s e não avisa quando chegam (21.327921ms)
✔ tela de conexão mostra cada estado (1.37901ms)
ℹ tests 454
ℹ suites 0
ℹ pass 454
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 65313.925935
```

`npm test && npm run typecheck && npm run build` - exit 0

```
ℹ tests 454
ℹ suites 0
ℹ pass 454
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 128914.582093

> tracelead@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit


> tracelead@0.1.0 build
> tsc -p tsconfig.json
```
