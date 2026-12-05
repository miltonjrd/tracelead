# next-panel-store proofs

**HEAD**: 96a7b65
**Tree**: clean
**Shell**: /bin/sh
**Result**: 67 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `browser captures/resultados-desktop.running.png` | pass |
| C2 | `browser captures/resultados-mobile.running.png` | pass |
| C3 | `run web / ✔ NPS-01 AC3:` | pass |
| C4 | `run web / ✔ NPS-01 AC4:` | pass |
| C5 | `run web / ✔ NPS-01 AC5:` | pass |
| C6 | `run web / ✔ NPS-01 AC6:` | pass |
| C7 | `run web / ✔ NPS-01 AC7:` | pass |
| C8 | `run web / ✔ NPS-01 AC8:` | pass |
| C9 | `run web / ✔ NPS-01 AC9:` | pass |
| C10 | `run web / ✔ NPS-01 AC10:` | pass |
| C11 | `run web / ✔ NPS-02 AC1:` | pass |
| C12 | `run web / ✔ NPS-02 AC2:` | pass |
| C13 | `run web / ✔ NPS-02 AC3:` | pass |
| C14 | `run web / ✔ NPS-02 AC4:` | pass |
| C15 | `run web / ✔ NPS-02 AC5:` | pass |
| C16 | `run web / ✔ NPS-02 AC6:` | pass |
| C17 | `browser captures/funil-desktop.running.png` | pass |
| C18 | `browser captures/funil-mobile.running.png` | pass |
| C19 | `browser captures/funil-vazio-desktop.running.png` | pass |
| C20 | `browser captures/funil-vazio-mobile.running.png` | pass |
| C21 | `run web / ✔ NPS-03 AC5:` | pass |
| C22 | `run web / ✔ NPS-03 AC6:` | pass |
| C23 | `run web / ✔ NPS-03 AC7:` | pass |
| C24 | `run web / ✔ NPS-03 AC8:` | pass |
| C25 | `run web / ✔ NPS-03 AC9:` | pass |
| C26 | `run web / ✔ NPS-03 AC10:` | pass |
| C27 | `run web / ✔ NPS-03 AC11:` | pass |
| C28 | `run web / ✔ NPS-03 AC12:` | pass |
| C29 | `run web / ✔ NPS-03 AC13:` | pass |
| C30 | `run web / ✔ NPS-03 AC14:` | pass |
| C31 | `run web / ✔ NPS-03 AC15:` | pass |
| C32 | `run web / ✔ NPS-03 AC16:` | pass |
| C33 | `run web / ✔ NPS-03 AC17:` | pass |
| C34 | `run web / ✔ NPS-03 AC18:` | pass |
| C35 | `run unit / ✔ NPS-03 AC19:` | pass |
| C36 | `run web / ✔ NPS-03 AC20:` | pass |
| C37 | `browser captures/whatsapp-conectado-desktop.running.png` | pass |
| C38 | `browser captures/whatsapp-conectado-mobile.running.png` | pass |
| C39 | `browser captures/whatsapp-desconectado-desktop.running.png` | pass |
| C40 | `browser captures/whatsapp-desconectado-mobile.running.png` | pass |
| C41 | `browser captures/whatsapp-qr-desktop.running.png` | pass |
| C42 | `browser captures/whatsapp-qr-mobile.running.png` | pass |
| C43 | `run web / ✔ NPS-04 AC7:` | pass |
| C44 | `run web / ✔ NPS-04 AC8:` | pass |
| C45 | `run web / ✔ NPS-04 AC9:` | pass |
| C46 | `run web / ✔ NPS-04 AC10:` | pass |
| C47 | `run web / ✔ NPS-04 AC11:` | pass |
| C48 | `run web / ✔ NPS-05 AC1:` | pass |
| C49 | `run web / ✔ NPS-05 AC2:` | pass |
| C50 | `run web / ✔ NPS-05 AC3:` | pass |
| C51 | `run web / ✔ NPS-05 AC4:` | pass |
| C52 | `run unit / ✔ NPS-05 AC5:` | pass |
| C53 | `run web / ✔ NPS-05 AC6:` | pass |
| C54 | `run web / ✔ NPS-06 AC1:` | pass |
| C55 | `run web / ✔ NPS-06 AC2:` | pass |
| C56 | `run web / ✔ NPS-06 AC3:` | pass |
| C57 | `run web / ✔ NPS-06 AC4:` | pass |
| C58 | `run web / ✔ NPS-06 AC5:` | pass |
| C59 | `run web / ✔ NPS-06 AC6:` | pass |
| C60 | `run web / ✔ NPS-06 AC7:` | pass |
| C61 | `run web / ✔ NPS-06 AC8:` | pass |
| C62 | `npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web` | pass |
| C63 | `run web / ✔ NPS EDGE1:` | pass |
| C64 | `run web / ✔ NPS EDGE2:` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |
| Build | `npm run web:build` | pass |

## Output

`Run web` - exit 0

```
✔ sem resposta do worker a tela continua consultando (0.16171ms)
API interna do WhatsApp não respondeu
✔ cliente da API interna desiste em 3 segundos (3021.556386ms)
API interna do WhatsApp não respondeu
API interna do WhatsApp não respondeu
✔ cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível (71.102495ms)
✔ cliente da API interna manda o comando com o token e devolve estado ou limite (17.542703ms)
ℹ tests 225
ℹ suites 1
ℹ pass 225
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 465662.712179
```

`Run unit` - exit 0

```
✔ registra abertura e fechamento com o código e o tempo de silêncio (15.154552ms)
✔ reinício acima do limite reabre só até o limite (19.768025ms)
✔ watchdog reabre sessão conectada que ficou muda por horas (17.293793ms)
✔ watchdog não mexe em sessão que recebeu mensagem recentemente (12.191418ms)
✔ watchdog reabre conexão travada em conectando (16.694023ms)
✔ avisa quando os pendentes não chegam em 45s e não avisa quando chegam (20.660243ms)
✔ tela de conexão mostra cada estado (12.76012ms)
ℹ tests 500
ℹ suites 0
ℹ pass 500
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 62845.836792
```

`npm run typecheck && npm run build && npm run web:build && npm test && npm run test:web` - exit 0

```
✔ sem resposta do worker a tela continua consultando (0.154463ms)
API interna do WhatsApp não respondeu
✔ cliente da API interna desiste em 3 segundos (3020.686997ms)
API interna do WhatsApp não respondeu
API interna do WhatsApp não respondeu
✔ cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível (70.774952ms)
✔ cliente da API interna manda o comando com o token e devolve estado ou limite (17.962588ms)
ℹ tests 225
ℹ suites 1
ℹ pass 225
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 454570.637185
```
