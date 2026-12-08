# whatsapp-pairing-code proofs

**HEAD**: 55145a3
**Tree**: dirty - .claude/skills/tlc-spec-driven/scripts/__pycache__/
**Shell**: /bin/sh
**Result**: 30 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `run unit / ✔ o número aceita formatação, + e 55 à frente e vira 55 + DDD + número` | pass |
| C2 | `run unit / ✔ número inválido não vira número de pareamento` | pass |
| C3 | `run unit / ✔ nos estados sem sessão a tela oferece o código e o QR` | pass |
| C4 | `run unit / ✔ com número válido a sessão pede o código e passa a aguardando_codigo` | pass |
| C5 | `run unit / ✔ em aguardando_codigo a tela mostra o código em grupos de 4 e as instruções` | pass |
| C6 | `run unit / ✔ em aguardando_codigo o QR não aparece` | pass |
| C7 | `run web / ✔ copiar o código copia 8 caracteres sem hífen e mostra Copiado por 3 segundos` | pass |
| C8 | `run unit / ✔ com o código aceito a sessão fica conectada com o número do WhatsApp` | pass |
| C9 | `run unit / ✔ conectar sem número abre o QR como antes` | pass |
| C10 | `run unit / ✔ aguardando_codigo faz a tela consultar de novo e leva o código` | pass |
| C11 | `run web / ✔ número inválido mostra a orientação e não chama o worker` | pass |
| C12 | `run web / ✔ o número digitado com formatação chega ao worker normalizado` | pass |
| C13 | `run unit / ✔ recusa do WhatsApp volta a desconectado com motivo código e sem login salvo` | pass |
| C14 | `run web / ✔ worker fora do ar mostra a mensagem de indisponibilidade` | pass |
| C15 | `run unit / ✔ dois pedidos seguidos mantêm uma sessão e um código` | pass |
| C16 | `run unit / ✔ sessão ativa ignora novo pedido de código` | pass |
| C17 | `run unit / ✔ aos 2 minutos o código expira e o socket fecha` | pass |
| C18 | `run unit / ✔ código expirado mostra a mensagem e Receber novo código` | pass |
| C19 | `run unit / ✔ expirar ou desconectar durante o código apaga o login incompleto` | pass |
| C20 | `run unit / ✔ reinício com login incompleto abre desconectado e apaga as credenciais` | pass |
| C21 | `run unit / ✔ logout pelo celular oferece o código e o QR` | pass |
| C22 | `run unit / ✔ sistema rotula aguardando_codigo com tom de aviso` | pass |
| C23 | `run unit / ✔ sistema rotula codigo_expirado com tom de erro` | pass |
| C24 | `run web / ✔ o painel avisa conexão em andamento enquanto aguarda o código` | pass |
| C25 | `run unit / ✔ desconectar em aguardando_codigo encerra a sessão` | pass |
| C26 | `run web / ✔ a 390 px a tela do código não rola na horizontal` | pass |
| C27 | `run unit / ✔ log e visão do admin não guardam número nem código` | pass |
| C28 | `run unit / ✔ a API interna entrega o código só à loja dona` | pass |
| C29 | `run unit / ✔ o número vai só no corpo do POST ao worker` | pass |
| Build | `npm run typecheck` | pass |

## Output

`Run unit` - exit 0

```
✔ a recusa do código vem no modelo só com o motivo código (0.207585ms)
✔ nos estados sem sessão a tela oferece o código e o QR (8.887213ms)
✔ em aguardando_codigo a tela mostra o código em grupos de 4 e as instruções (0.582775ms)
✔ em aguardando_codigo o QR não aparece (0.441559ms)
✔ código expirado mostra a mensagem e Receber novo código (0.520277ms)
✔ a falha do pedido de código mostra a orientação e o formulário (0.642421ms)
✔ logout pelo celular oferece o código e o QR (0.463752ms)
ℹ tests 53
ℹ suites 0
ℹ pass 53
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3021.439594
```

`Run web` - exit 0

```

✔ número inválido mostra a orientação e não chama o worker (1067.242992ms)
✔ o número digitado com formatação chega ao worker normalizado (116.509701ms)
✔ worker fora do ar mostra a mensagem de indisponibilidade (66.48609ms)
✔ copiar o código copia 8 caracteres sem hífen e mostra Copiado por 3 segundos (3533.232614ms)
✔ o painel avisa conexão em andamento enquanto aguarda o código (112.490436ms)
✔ a 390 px a tela do código não rola na horizontal (2522.153259ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8876.041185
```
