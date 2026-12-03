# next-admin-rest verification

**Verdict**: FAIL
**Proofs**: `proofs.md` at 364d00e
**Verifier**: independent sub-agent (author != verifier)
**Diff**: 4969c9c..364d00e

## Checks

Os arquivos são de `test/web/`, salvo `adminSystemView.test.ts`, que é de `test/`.

| Check | Test | Holds |
| --- | --- | --- |
| C1 | `browser captures/exportacoes-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C2 | `browser captures/exportacoes-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C3 | `browser captures/sistema-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C4 | `browser captures/sistema-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C5 | `browser captures/atendimento-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C6 | `browser captures/atendimento-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C7 | `browser captures/conversas-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C8 | `browser captures/conversas-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C9 | `browser captures/conversa-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C10 | `browser captures/conversa-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C11 | `browser captures/leituras-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C12 | `browser captures/leituras-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C13 | `browser captures/opcoes-desktop.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C14 | `browser captures/opcoes-mobile.running.png` | não julgado aqui - é do agente de telas (screens.md); ver o achado dos 1280 px |
| C15 | `adminWidth.test.ts` `NAR-01 AC15` | sim (Sistema só em Baileys; sondei Cloud API a 390 px e coube) |
| C16 | `adminWidth.test.ts` `NAR-01 AC16` | sim |
| C17 | `adminWidth.test.ts` `NAR-01 AC17` | sim |
| C18 | `adminScreens.test.ts` `NAR-01 AC18: as sete telas` | sim |
| C19 | `adminSystem.test.ts` e `adminAttendance.test.ts` e `adminConversations.test.ts` e `adminExports.test.ts` e `adminConversation.test.ts` `NAR-01 AC19` | sim - os sete estados citados aparecem entre esses testes |
| C20 | `adminScreens.test.ts` `NAR-01 AC20: sem sessão` | sim |
| C21 | `adminScreens.test.ts` e `adminConversation.test.ts` `NAR-01 AC21` | sim |
| C22 | `adminSystemView.test.ts` `NAR-01 AC22: o código do Next` | não - só procura nomes de uma lista; regra repetida no Next passa |
| C23 | `adminConversation.test.ts` `NAR-01 AC23` | sim (só o log do Next é lido) |
| C24 | `adminExports.test.ts` e `adminConversation.test.ts` e `adminOptions.test.ts` `NAR-02 AC1` | sim |
| C25 | `adminAttendance.test.ts`, `adminReadings.test.ts` e `adminConversations.test.ts` `NAR-02 AC2` | sim |
| C26 | `adminAttendance.test.ts` e `adminReadings.test.ts` `NAR-02 AC3` | sim |
| C27 | `adminExports.test.ts` `NAR-02 AC4` | sim |
| C28 | `adminExports.test.ts` `NAR-02 AC5` | sim - rede, 500 e o intervalo de 5 s |
| C29 | `adminExports.test.ts` `NAR-02 AC6` | sim |
| C30 | `adminExports.test.ts` e `adminConversation.test.ts` `NAR-02 AC7` | sim |
| C31 | `adminExports.test.ts`, `adminConversation.test.ts` e `adminOptions.test.ts` `NAR-02 AC8` | sim - três controles de cerca de treze |
| C32 | `adminExports.test.ts` e `adminConversation.test.ts` `NAR-02 AC9` | sim - nunca com ficha não salva (achado) |
| C33 | `adminExports.test.ts` `NAR-03 AC1` | sim |
| C34 | `adminExports.test.ts` `NAR-03 AC2` | sim |
| C35 | `adminExports.test.ts` `NAR-03 AC3` | sim |
| C36 | `adminExports.test.ts` `NAR-03 AC4` | sim |
| C37 | `adminSystem.test.ts` `NAR-03 AC5` | sim (o apagamento do texto é afirmado em `adminSystemView.test.ts`) |
| C38 | `adminSystem.test.ts` `NAR-03 AC6` | sim |
| C39 | `adminSystem.test.ts` `NAR-03 AC7` | sim |
| C40 | `adminSystem.test.ts` `NAR-03 AC8` | sim |
| C41 | `adminSystem.test.ts` `NAR-03 AC9` | sim |
| C42 | `adminSystem.test.ts` `NAR-03 AC10` | sim |
| C43 | `adminSystem.test.ts` `NAR-03 AC11` | sim |
| C44 | `adminSystem.test.ts` `NAR-03 AC12` | sim (o gasto que falha só em `adminSystemApi.test.ts`) |
| C45 | `adminSystem.test.ts` `NAR-03 AC13` | sim |
| C46 | `adminConversation.test.ts` `NAR-04 AC1: "Salvar ficha"` | sim |
| C47 | `adminConversation.test.ts` `NAR-04 AC2` | sim |
| C48 | `adminConversation.test.ts` `NAR-04 AC3` | sim |
| C49 | `adminConversation.test.ts` `NAR-04 AC4` | sim |
| C50 | `adminConversation.test.ts` `NAR-04 AC5` | sim |
| C51 | `adminConversation.test.ts` `NAR-04 AC6` | sim |
| C52 | `adminConversation.test.ts` `NAR-04 AC7` | sim |
| C53 | `adminConversation.test.ts` `NAR-04 AC8` | sim (o arquivo de áudio apagado não é lido, só o player some) |
| C54 | `adminConversation.test.ts` `NAR-04 AC9` | sim |
| C55 | `adminConversation.test.ts` `NAR-04 AC10` | sim |
| C56 | `adminConversations.test.ts` e `adminConversation.test.ts` `NAR-04 AC11` | sim |
| C57 | `adminConversations.test.ts` `NAR-04 AC12` | sim |
| C58 | `adminConversations.test.ts` `NAR-04 AC13` | sim |
| C59 | `adminOptions.test.ts` `NAR-05 AC1` | sim |
| C60 | `adminOptions.test.ts` `NAR-05 AC2` | sim |
| C61 | `adminOptions.test.ts` `NAR-05 AC3` | sim |
| C62 | `adminOptions.test.ts` `NAR-05 AC4` | sim |
| C63 | `adminOptions.test.ts` `NAR-05 AC5` | sim |
| C64 | `adminSystem.test.ts` e `adminOptions.test.ts` `NAR-06 AC1` | acrescentado na passada de correção; o Verifier não o julgou |

## Findings

| Finding | Evidence | Fix | Closed |
| --- | --- | --- | --- |
| A prova `Run web` está vermelha em HEAD, e a suíte inteira é o gate do fim da feature | `proofs.md`: exit 1, `test/web/alerts.test.ts:120` `NPC-EDGE 2` com `page.waitForURL: net::ERR_ABORTED`. Rodei o teste isolado uma vez e o arquivo três vezes em 364d00e: passou. É intermitente; a causa não foi apurada. O arquivo de teste não mudou no intervalo | estabilizar a espera (ou o redirecionamento) e rodar `check_proofs.py` de novo || `957ebe4` - `alerts.test.ts` NPC-EDGE 2 |
| A 1280 px o produto desfaz sobreposições que as capturas obrigatórias desenham, sem aprovação | `conversas-desktop.png` e `sistema-desktop.png` mostram campos de filtro e do Google Ads sobrepostos; `conversas-desktop.running.png` não. A regra `.grid-form` de `public/app.css` vale em qualquer largura. AD-004 e `## Differences from the source` autorizam só os 390 px e os 4 px da ficha. Contradiz C3 e C7 como escritos | levar ao usuário: aprovar e registrar a diferença a 1280 px, ou limitar a regra à largura estreita | `7f3fc12` - C3, C7; depois, por AD-005, `66b8354` - `adminWidth.test.ts` AD-005 |
| C22 não prova que o Next não repete as regras | `test/adminSystemView.test.ts` `NAR-01 AC22` só aplica um regex de nomes aos fontes de `web/`. Uma regra reescrita no Next (período, filtro, limite de amostra) passa; `resolvePeriod` e `noteFromBody`, citados no design, nem estão na lista | afirmar a lista do que `web/` pode importar de `src/services` e o resultado das rotas nos valores de borda, ou aceitar o limite com o usuário | `e852b0c` - C22 |
| Sem teste: o que é digitado na ficha com o "Salvar ficha" pendente continua não salvo, e salvar durante a paginação relê a página | `web/app/admin/conversation-view.tsx`, `save()`: o filtro de `sent` e `if (loading) reread()`. Nenhum teste digita com o POST retido nem salva com a outra página pendente. No navegador o primeiro caso funciona hoje | testes com `hold` no POST (digitar, soltar, conferir o texto e o aviso de saída) e no GET da página 2 | `1feb915` - C46, C50 |
| Sem teste: sessão vencida com a ficha não salva vai para `/login` sem o aviso de saída segurar | `setUnsaved(false)` em `send.ts`, `app.tsx` (`read`) e `use-waiting-count.ts` pode ser removido sem teste falhar: o `NAR-02 AC9` da conversa salva sem ter digitado. No navegador, com a ficha suja, hoje chega a `/login` sem diálogo | digitar na ficha antes de expirar a sessão, na gravação e na leitura, e afirmar `/login` sem diálogo | `1e71e4a` - C32 |
| Sem teste no navegador: regras de tela do admin que mudaram de lugar | (a) conversa com venda: sem "Motivo de perda" e com "A conversa tem venda, então não há motivo de perda." (`conversation-view.tsx`); (b) o quadro "Confira a conexão." com os motivos em Sistema (`system-view.tsx`, `WhatsAppCard`) - os testes cobrem o DTO e a tela do painel, não esta. Em (a) sondei o navegador e está certo hoje | um teste para cada em `test/web/` | `138206f` - C19 |
| Salvar em Sistema apaga o que foi digitado no mesmo formulário enquanto a resposta não chegava | Reproduzido: com o POST do Google Ads retido, digitei em "Conversão de lead" e soltei; o campo voltou a `""`. `system-view.tsx` faz `setAds({})` e `setAnalysis({})`; a ficha já trata isso. Pelo código, o mesmo campo em Opções se comporta igual. Nenhum critério cobre o próprio formulário (C45 fala dos outros) | remover só os valores que foram enviados, como em `conversation-view.tsx`, com teste; ou o usuário aceita (exige critério novo para corrigir) | `2d4bcb7` - C64 |

## Own examples

Testes descartáveis no scratchpad, em 364d00e, sem tocar na árvore do projeto.

- Amostra: `n` 0, 1, 50, 51, -3 e `x` deram 5, 1, 50, 50, 1 e 5; 55 ids no endereço viram 50; ids repetidos ou inválidos saem; `amostra=` vazia mostra o texto de sorteio vazio.
- Observação com 2000 caracteres grava e com 2001 é recusada sem sobrescrever; prazo 5 e 480 gravam, e 4, 481, 5.5 e vazio são recusados; `de` igual a `ate` vale sem aviso.
- A 390 px, Sistema em Cloud API com identificador longo, Atendimento, Leituras, Opções e Exportações não rolam na horizontal.

## Notes

Observação sem reprodução, fora dos achados: em `web/lib/worker.ts`, salvar a análise, limpar e ignorar usam o limite de 3 s. Um apagamento mais demorado responderia como falha de rede embora o worker continue apagando.
