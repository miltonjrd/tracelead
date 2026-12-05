# next-admin-daily proofs

**HEAD**: c143131
**Tree**: clean
**Shell**: /bin/sh
**Result**: 42 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `browser captures/lojas-desktop.running.png` | pass |
| C2 | `browser captures/lojas-mobile.running.png` | pass |
| C3 | `browser captures/novo-desktop.running.png` | pass |
| C4 | `browser captures/novo-mobile.running.png` | pass |
| C5 | `browser captures/criado-desktop.running.png` | pass |
| C6 | `browser captures/criado-mobile.running.png` | pass |
| C7 | `browser captures/relatorio-desktop.running.png` | pass |
| C8 | `browser captures/relatorio-mobile.running.png` | pass |
| C9 | `browser captures/contatos-desktop.running.png` | pass |
| C10 | `browser captures/contatos-mobile.running.png` | pass |
| C11 | `browser captures/vendas-desktop.running.png` | pass |
| C12 | `browser captures/vendas-mobile.running.png` | pass |
| C13 | `browser captures/sem-resposta-desktop.running.png` | pass |
| C14 | `browser captures/sem-resposta-mobile.running.png` | pass |
| C15 | `run web / ✔ NAD-01 AC15:` | pass |
| C16 | `run web / ✔ NAD-01 AC16:` | pass |
| C17 | `run web / ✔ NAD-01 AC17:` | pass |
| C18 | `run web / ✔ NAD-01 AC18:` | pass |
| C19 | `run unit / ✔ NAD-01 AC19:` | pass |
| C20 | `run web / ✔ NAD-02 AC1:` | pass |
| C21 | `run web / ✔ NAD-02 AC2:` | pass |
| C22 | `run web / ✔ NAD-02 AC3:` | pass |
| C23 | `run web / ✔ NAD-02 AC4:` | pass |
| C24 | `run web / ✔ NAD-02 AC5:` | pass |
| C25 | `run web / ✔ NAD-02 AC6:` | pass |
| C26 | `run web / ✔ NAD-02 AC7:` | pass |
| C27 | `run web / ✔ NAD-02 AC8:` | pass |
| C28 | `run web / ✔ NAD-02 AC9:` | pass |
| C29 | `run web / ✔ NAD-02 AC10:` | pass |
| C30 | `run web / ✔ NAD-02 AC11:` | pass |
| C31 | `run web / ✔ NAD-02 AC12:` | pass |
| C32 | `run web / ✔ NAD-02 AC13:` | pass |
| C33 | `run web / ✔ NAD-02 AC14:` | pass |
| C34 | `run web / ✔ NAD-02 AC15:` | pass |
| C35 | `run web / ✔ NAD-02 AC16:` | pass |
| C36 | `run web / ✔ NAD-02 AC17:` | pass |
| C37 | `run web / ✔ NAD-02 AC18:` | pass |
| C38 | `run web / ✔ NAD-02 AC19:` | pass |
| C39 | `run web / ✔ NAD-02 AC20:` | pass |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |
| Build | `npm run web:build` | pass |

## Output

`Run web` - exit 0

```
✔ sem resposta do worker a tela continua consultando (0.162809ms)
API interna do WhatsApp não respondeu
✔ cliente da API interna desiste em 3 segundos (3020.697061ms)
API interna do WhatsApp não respondeu
API interna do WhatsApp não respondeu
✔ cliente da API interna trata erro, corpo inválido e worker fora do ar como indisponível (67.413653ms)
✔ cliente da API interna manda o comando com o token e devolve estado ou limite (18.040851ms)
ℹ tests 311
ℹ suites 1
ℹ pass 311
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 541014.635616
```

`Run unit` - exit 0

```
✔ registra abertura e fechamento com o código e o tempo de silêncio (13.64088ms)
✔ reinício acima do limite reabre só até o limite (18.825103ms)
✔ watchdog reabre sessão conectada que ficou muda por horas (16.249912ms)
✔ watchdog não mexe em sessão que recebeu mensagem recentemente (11.541454ms)
✔ watchdog reabre conexão travada em conectando (15.883195ms)
✔ avisa quando os pendentes não chegam em 45s e não avisa quando chegam (19.632961ms)
✔ tela de conexão mostra cada estado (9.571221ms)
ℹ tests 514
ℹ suites 0
ℹ pass 514
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 64539.204442
```
