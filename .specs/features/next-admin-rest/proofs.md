# next-admin-rest proofs

**HEAD**: 364d00e
**Tree**: clean
**Shell**: /bin/sh
**Result**: 52 pass, 15 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `browser captures/exportacoes-desktop.running.png` | **not judged** (screens.md) |
| C2 | `browser captures/exportacoes-mobile.running.png` | **not judged** (screens.md) |
| C3 | `browser captures/sistema-desktop.running.png` | **not judged** (screens.md) |
| C4 | `browser captures/sistema-mobile.running.png` | **not judged** (screens.md) |
| C5 | `browser captures/atendimento-desktop.running.png` | **not judged** (screens.md) |
| C6 | `browser captures/atendimento-mobile.running.png` | **not judged** (screens.md) |
| C7 | `browser captures/conversas-desktop.running.png` | **not judged** (screens.md) |
| C8 | `browser captures/conversas-mobile.running.png` | **not judged** (screens.md) |
| C9 | `browser captures/conversa-desktop.running.png` | **not judged** (screens.md) |
| C10 | `browser captures/conversa-mobile.running.png` | **not judged** (screens.md) |
| C11 | `browser captures/leituras-desktop.running.png` | **not judged** (screens.md) |
| C12 | `browser captures/leituras-mobile.running.png` | **not judged** (screens.md) |
| C13 | `browser captures/opcoes-desktop.running.png` | **not judged** (screens.md) |
| C14 | `browser captures/opcoes-mobile.running.png` | **not judged** (screens.md) |
| C15 | `run web / ✔ NAR-01 AC15:` | pass |
| C16 | `run web / ✔ NAR-01 AC16:` | pass |
| C17 | `run web / ✔ NAR-01 AC17:` | pass |
| C18 | `run web / ✔ NAR-01 AC18:` | pass |
| C19 | `run web / ✔ NAR-01 AC19:` | pass |
| C20 | `run web / ✔ NAR-01 AC20:` | pass |
| C21 | `run web / ✔ NAR-01 AC21:` | pass |
| C22 | `run unit / ✔ NAR-01 AC22:` | pass |
| C23 | `run web / ✔ NAR-01 AC23:` | pass |
| C24 | `run web / ✔ NAR-02 AC1:` | pass |
| C25 | `run web / ✔ NAR-02 AC2:` | pass |
| C26 | `run web / ✔ NAR-02 AC3:` | pass |
| C27 | `run web / ✔ NAR-02 AC4:` | pass |
| C28 | `run web / ✔ NAR-02 AC5:` | pass |
| C29 | `run web / ✔ NAR-02 AC6:` | pass |
| C30 | `run web / ✔ NAR-02 AC7:` | pass |
| C31 | `run web / ✔ NAR-02 AC8:` | pass |
| C32 | `run web / ✔ NAR-02 AC9:` | pass |
| C33 | `run web / ✔ NAR-03 AC1:` | pass |
| C34 | `run web / ✔ NAR-03 AC2:` | pass |
| C35 | `run web / ✔ NAR-03 AC3:` | pass |
| C36 | `run web / ✔ NAR-03 AC4:` | pass |
| C37 | `run web / ✔ NAR-03 AC5:` | pass |
| C38 | `run web / ✔ NAR-03 AC6:` | pass |
| C39 | `run web / ✔ NAR-03 AC7:` | pass |
| C40 | `run web / ✔ NAR-03 AC8:` | pass |
| C41 | `run web / ✔ NAR-03 AC9:` | pass |
| C42 | `run web / ✔ NAR-03 AC10:` | pass |
| C43 | `run web / ✔ NAR-03 AC11:` | pass |
| C44 | `run web / ✔ NAR-03 AC12:` | pass |
| C45 | `run web / ✔ NAR-03 AC13:` | pass |
| C46 | `run web / ✔ NAR-04 AC1:` | pass |
| C47 | `run web / ✔ NAR-04 AC2:` | pass |
| C48 | `run web / ✔ NAR-04 AC3:` | pass |
| C49 | `run web / ✔ NAR-04 AC4:` | pass |
| C50 | `run web / ✔ NAR-04 AC5:` | pass |
| C51 | `run web / ✔ NAR-04 AC6:` | pass |
| C52 | `run web / ✔ NAR-04 AC7:` | pass |
| C53 | `run web / ✔ NAR-04 AC8:` | pass |
| C54 | `run web / ✔ NAR-04 AC9:` | pass |
| C55 | `run web / ✔ NAR-04 AC10:` | pass |
| C56 | `run web / ✔ NAR-04 AC11:` | pass |
| C57 | `run web / ✔ NAR-04 AC12:` | pass |
| C58 | `run web / ✔ NAR-04 AC13:` | pass |
| C59 | `run web / ✔ NAR-05 AC1:` | pass |
| C60 | `run web / ✔ NAR-05 AC2:` | pass |
| C61 | `run web / ✔ NAR-05 AC3:` | pass |
| C62 | `run web / ✔ NAR-05 AC4:` | pass |
| C63 | `run web / ✔ NAR-05 AC5:` | pass |
| Run web | `npm run web:build && npx tsx --test --test-concurrency=1 --test-timeout=600000 --test-reporter=spec test/web/*` | **fail** - exit 1 |
| Build | `npm run typecheck` | pass |
| Build | `npm run build` | pass |
| Build | `npm run web:build` | pass |

## Output

`Run web` - exit 1

```
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 791121.409007

✖ failing tests:

test at test/web/alerts.test.ts:120:1
✖ NPC-EDGE 2: sessão expirada leva a /login na próxima consulta de alertas (765.150354ms)
  page.waitForURL: net::ERR_ABORTED; maybe frame was detached?
  =========================== logs ===========================
  waiting for navigation to "**/login" until "load"
  ============================================================
      at TestContext.<anonymous> (/home/milton/projetos/tracker/test/web/alerts.test.ts:124:14)
```

`Run unit` - exit 0

```
✔ registra abertura e fechamento com o código e o tempo de silêncio (17.925241ms)
✔ reinício acima do limite reabre só até o limite (24.993251ms)
✔ watchdog reabre sessão conectada que ficou muda por horas (20.751257ms)
✔ watchdog não mexe em sessão que recebeu mensagem recentemente (16.029511ms)
✔ watchdog reabre conexão travada em conectando (21.611616ms)
✔ avisa quando os pendentes não chegam em 45s e não avisa quando chegam (25.454991ms)
✔ tela de conexão mostra cada estado (14.604514ms)
ℹ tests 534
ℹ suites 0
ℹ pass 534
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 74234.897677
```
