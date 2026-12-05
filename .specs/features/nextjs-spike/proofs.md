# nextjs-spike proofs

**HEAD**: 80e0412
**Tree**: clean
**Shell**: /bin/sh
**Result**: 37 pass, 0 fail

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
| C14 | `run web / ✔ C14:` | pass |
| C15 | `run web / ✔ C15:` | pass |
| C16 | `run web / ✔ C16:` | pass |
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
| C30 | `run web / ✔ C30:` | pass |
| C31 | `run web / ✔ C31:` | pass |
| C32 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C33 | `walk - verificado no navegador ou na leitura do relatório, com o resultado anotado no Handoff` | pass (Walked) |
| C34 | `run web / ✔ C34:` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |
| Build | `npm run web:build --if-present` | pass |

## Output

`Run web` - exit 0

```
✔ sem resposta do worker a tela continua consultando (0.350007ms)
API interna do WhatsApp não respondeu
✔ cliente da API interna desiste em 3 segundos (3023.563142ms)
API interna do WhatsApp não respondeu
API interna do WhatsApp não respondeu
✔ cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível (73.58009ms)
✔ cliente da API interna manda o comando com o token e devolve estado ou limite (20.112441ms)
ℹ tests 36
ℹ suites 0
ℹ pass 36
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 572203.308083
```

`Run unit` - exit 0

```
✔ registra abertura e fechamento com o código e o tempo de silêncio (14.877003ms)
✔ reinício acima do limite reabre só até o limite (19.961119ms)
✔ watchdog reabre sessão conectada que ficou muda por horas (16.521758ms)
✔ watchdog não mexe em sessão que recebeu mensagem recentemente (11.950016ms)
✔ watchdog reabre conexão travada em conectando (16.605398ms)
✔ avisa quando os pendentes não chegam em 45s e não avisa quando chegam (21.270051ms)
✔ tela de conexão mostra cada estado (1.157331ms)
ℹ tests 454
ℹ suites 0
ℹ pass 454
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 99605.479226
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
ℹ duration_ms 70594.296068

> tracelead@0.1.0 typecheck
> tsc -p tsconfig.json --noEmit


> tracelead@0.1.0 build
> tsc -p tsconfig.json
```
