# nextjs-spike verification

**Verdict**: FAIL na primeira rodada. Os cinco achados foram fechados em `bba5030`, com as provas repetidas pelo autor, sem segunda verificação independente.
**Proofs**: `proofs.md` at 8900e2a
**Verifier**: independent sub-agent (author != verifier)

## Checks

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `test/web/screen.test.ts` `C1: a tela mostra o aviso de conexão do connectionHealth para a loja da sessão` | no - só exercita o motivo `cliques`; com `lastEventAt` descartado em `page.tsx`, o motivo `silencio` some e o teste continua verde |
| C2 | `test/web/boot.test.ts` `C2: abrir o banco pelo Next não aplica migração pendente` | yes |
| C3 | `test/web/session.test.ts` `C3: 100 pedidos que gravam, com o worker gravando junto, não dão banco ocupado` | yes - com `busy_timeout = 0` numa cópia, falhou com `SQLITE_BUSY` em 2 de 3 execuções |
| C4 | `npm test && npm run typecheck && npm run build` (454 testes, 0 falhas em `proofs.md`) | yes |
| C5 | `test/web/session.test.ts` `C5: o cookie do login do Fastify abre a tela do Next` | yes |
| C6 | `test/web/session.test.ts` `C6: sem sessão válida o Next manda para /login sem dados da loja` | yes - os quatro casos |
| C7 | `test/web/session.test.ts` `C7: admin é mandado para /admin` | yes |
| C8 | `test/web/session.test.ts` `C8: quem precisa trocar a senha é mandado para /senha` | yes |
| C9 | `test/web/session.test.ts` `C9: o pedido que renova a sessão reenvia o cookie com os atributos do Fastify` | yes |
| C10 | `test/web/session.test.ts` `C10: depois do logout no Fastify o mesmo cookie vai para /login` | yes |
| C11 | `test/web/screen.test.ts` `C11: ação com Origin de outro host é recusada sem chamar o worker` | yes - o teste só envia `conectar` sem JavaScript; `desconectar` pelo caminho com JavaScript foi sondado e também é recusado |
| C12 | `test/web/screen.test.ts` `C12: cada um dos oito estados aparece com um texto distinto` | yes - quem sustenta o critério são os oito textos conferidos um a um; a contagem de 8 marcações distintas sozinha não bastaria |
| C13 | `test/web/screen.test.ts` `C13: em aguardando_qr a tela traz o desenho do código atual do worker` | yes |
| C14 | walk (sem teste automatizado com este ID) | yes - walk refeito pelo Verifier em Chromium; ver o achado sobre a cobertura |
| C15 | walk (sem teste automatizado com este ID) | yes - walk refeito pelo Verifier, com os três botões; ver o achado sobre a cobertura |
| C16 | walk (sem teste automatizado com este ID) | yes - walk refeito pelo Verifier, cancelando e aceitando; ver o achado sobre a cobertura |
| C17 | `test/web/screen.test.ts` `C17: com o limite atingido a tela mostra "Limite de conexões atingido"` | yes |
| C18 | `test/web/screen.test.ts` `C18: loja cloud vê que não há nada para conectar, sem botão` | yes |
| C19 | `test/web/screen.test.ts` `C19: worker com erro, fora do ar ou mudo gera a mensagem de falha, sem "Desconectado"` | yes |
| C20 | `test/web/screen.test.ts` `C20: identificador de loja enviado pelo navegador é ignorado` | yes |
| C21 | `test/internalApi.test.ts` `C21: sem o token correto a API interna responde 401 e não toca nas sessões` | yes |
| C22 | `test/internalApi.test.ts` `C22: sem INTERNAL_API_TOKEN a API interna não abre porta` | yes |
| C23 | `test/web/screen.test.ts` `C23: os logs do worker e do Next não contêm o QR nem o token` | yes - o controle positivo do log do Next depende de C19 ter rodado antes no mesmo arquivo |
| C24 | `test/web/compose.test.ts` `C24: /painel/whatsapp e /_next chegam ao Next pelo Caddy` | yes |
| C25 | `test/web/compose.test.ts` `C25: os outros caminhos chegam ao Fastify` | yes - os caminhos citados chegam ao Fastify; variação de maiúsculas está nos achados |
| C26 | `test/web/compose.test.ts` `C26: nada da API interna responde de fora` | yes |
| C27 | `test/web/compose.test.ts` `C27: recriar o Next não recria nem reinicia o worker` | yes |
| C28 | `test/web/security.test.ts` `C28: a CSP traz as diretivas do Fastify com nonce só no script-src` | no - só pede duas páginas; `/_next/staticx` entrega HTML com scripts e sem CSP, e o teste continua verde |
| C29 | `test/web/security.test.ts` `C29: cada resposta da mesma página tem um nonce diferente` | yes |
| C30 | walk (sem teste automatizado com este ID) | yes - walk refeito pelo Verifier: zero violação de CSP e zero erro no console |
| C31 | `test/web/security.test.ts` `C31: o HTML vem com nosniff, Referrer-Policy e no-store` | no - só pede a tela com 200; o HTML de `/_next/staticx` vem sem `nosniff` e sem `Referrer-Policy` |
| C32 | walk: leitura de `result.md`, seção `As cinco dúvidas` | yes - cinco vereditos com evidência; a da CSP não menciona a falha do primeiro achado |
| C33 | walk: leitura de `result.md`, seções de ajustes, problemas e estimativa | yes |
| C34 | `test/web/browser.test.ts` `C34: depois de uma falha a tela continua consultando e volta sozinha quando o worker responde` | yes - critério criado depois da verificação; julgado pelo autor, não pelo Verifier: com a correção desfeita em `web/lib/view.ts`, o teste falhou por tempo esgotado |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| NEXT-05 AC 1 e AC 4: há página HTML do Next sem CSP, sem `nosniff` e sem `Referrer-Policy` | `web/proxy.ts:35`: o matcher `/((?!_next/static).*)` exclui todo caminho que começa com `_next/static`, não só a pasta. `GET /_next/staticx` pelo Caddy do Compose: 404 `text/html`, 10 tags `<script>`, os três cabeçalhos ausentes (`Cache-Control` do Next ainda traz `no-store`). Os arquivos inexistentes sob `/_next/static/` respondem `text/plain` | excluir apenas `_next/static/` (com a barra) e incluir `/_next/staticx` nos caminhos de C28 e C31 | bba5030: C28, C31 |
| C1 não protege o motivo de alerta `silencio` nem a passagem de `lastEventAt` do worker até `connectionHealth` | mutação numa cópia: `web/app/painel/whatsapp/page.tsx:15` passando `undefined` no lugar de `lastEventAt`; os 25 testes web fora do Compose passaram. `healthLine` para `silencio` (horas, cliques, singular e plural, `web/lib/view.ts:48`) não tem teste; `worker.test.ts` só confere `lastEventAt: null`. No HEAD, a sonda com 13 h de silêncio e 1 clique mostrou o texto certo | em C1, deixar `lastEventAt` com mais de 12 h, com um clique depois dele, e conferir a frase com horas e quantidade | bba5030: C1 |
| Depois de uma única falha do worker com a conexão em andamento, a tela para de consultar e não volta sozinha | `web/lib/view.ts` devolve `unavailable` sem `poll`, e `status.tsx:25` só agenda consulta com `poll`. No Chromium: estado `conectando`, API interna fechada até aparecer a mensagem de falha, API reaberta com o worker em `aguardando_qr`: 0 consultas em 6,5 s, mensagem mantida, sem botão. A mensagem manda tentar de novo e só recarregar a página resolve. AC 3 pede consulta enquanto o estado está em andamento; a tela atual com HTMX não troca o elemento quando a consulta falha na rede (leitura de `src/views/whatsapp.ts`, não executado) | continuar consultando quando a falha vier depois de um estado em andamento, ou oferecer um botão de nova tentativa; acrescentar um critério com ID novo e o seu check | bba5030: C34 (NEXT-07) |
| O comportamento no navegador (C14, C15, C16) e as violações de CSP (C30) não têm teste automatizado, e a matriz pede e2e para cada critério do app Next | mutação numa cópia: `POLL_MS = 600000` e remoção do `onSubmit={confirmDisconnect}`; os 25 testes web fora do Compose passaram (`view.test.ts` só confere a lista de estados com `poll`; o teste sem JavaScript não passa pela confirmação). No HEAD o walk do Verifier confirmou o comportamento. Também não há teste automatizado de uma ação atrás do Caddy, risco que `tasks.md` atribuiu à T9 | como o código será a base da migração, levar o walk para um teste de navegador: intervalo de 2 s por estado, sem recarga, confirmação cancelada e aceita, zero violação de CSP | bba5030: C14 a C16, C30, C34 e a ação atrás do Caddy em compose.test.ts |
| NEXT-04 AC 2, impacto baixo: variações de maiúsculas de `/painel/whatsapp` e `/_next/` vão para o Next | `Caddyfile.spike:4`: o matcher `path` do Caddy não diferencia maiúsculas. Pelo Compose, `/PAINEL/WHATSAPP` e `/_NEXT/x` devolveram o 404 HTML do Next (CSP com nonce). Não expõe dados; C25 não cobre o caso | usar um matcher que diferencie maiúsculas (`path_regexp`), ou registrar a diferença como aceita | bba5030: C25 |

## Sondagens

Feitas numa cópia de 8900e2a no scratchpad, já removida, com os sockets falsos de `test/fakeWhatsApp.ts`. Nada foi commitado. No Compose `tracelead-spike` só houve pedidos GET, sem conectar ao WhatsApp, e ele foi derrubado com `down -v`.

- **Origem (NEXT-02 AC 7):** `desconectar` sem JavaScript com `Origin` de outro host, do mesmo IP em outra porta, `null` e `localhost` no lugar de `127.0.0.1`: todos recusados com 500 e a sessão continuou `conectado`. Com JavaScript, reenviando a ação: outro host recusado; a origem certa (controle positivo) desconectou.
- **Limite de 3 s (NEXT-03 AC 8), tela inteira:** worker respondendo em 2,5 s mostrou o estado; em 3,5 s mostrou a mensagem de falha (3054 ms).
- **Walk no navegador:** consultas com intervalo entre 2012 e 2038 ms em `conectando`, `aguardando_qr` e `reconectando` (3 em 6,5 s cada); nenhuma em `desconectado`, `qr_expirado`, `conectado` e `substituida`. O QR trocou sozinho. "Conectar WhatsApp", "Gerar novo QR" e "Reconectar WhatsApp" chegaram a "Conectando…". Cancelar a confirmação não enviou POST; aceitar desconectou. Em "Reconectar" e "Desconectar" foi conferido que a página não recarregou (marcador em `window` mantido, nenhum evento `load`). `desconectado_logout` não passou pelo navegador.
- **Resposta 500:** com banco sem tabelas, o erro do proxy sai como `text/plain`, sem os cabeçalhos de segurança; não é página HTML, então não entrou como achado. A página de erro HTML geral continua "não provada", como diz `result.md`.
- **Não conferido:** os números de memória e de tamanho de imagem de `result.md` e o QR com o Baileys real.
