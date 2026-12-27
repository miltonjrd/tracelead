# TraceLead — vendas do WhatsApp × Google Ads

Liga **anúncio → conversa no WhatsApp → venda** e devolve leads e vendas ao Google Ads como conversões offline.

- `t.js` no site do cliente guarda o `gclid`/UTMs e, no clique do botão de WhatsApp, acrescenta um ref curto à mensagem (`(ref. 4F7KX)`).
- A conexão com o WhatsApp lê o ref e liga o telefone ao clique: por padrão a loja escaneia um QR code (Baileys); a Cloud API da Meta continua disponível como modo alternativo. Por padrão nada das conversas é guardado; veja [Análise de atendimento](#análise-de-atendimento).
- O cliente marca "Vendeu" + valor ou "Não comprou" no painel (`/painel`, instalável como app no celular). Cada loja monta seu funil em `/painel/funil` (já vem com a etapa "Orçamento") e escolhe a etapa de cada contato na lista; o funil é só organização e não altera o que vai ao Google Ads. O filtro "De / até" (ou os atalhos Ontem · 7 dias · 30 dias) mostra os contatos de dias anteriores, pela data do primeiro contato.
- Com o painel aberto, a loja é avisada de **lead sem resposta** com som e notificação; o gestor vê as esperas de todas as lojas. Veja [Alerta de lead sem resposta](#alerta-de-lead-sem-resposta).
- Em **Resultados** (`/painel/resultados`) a loja vê os números de um período, com atalhos Hoje · Ontem · 7 · 30 · 90 dias.
- O admin (`/admin`) vê o relatório semanal, corrige vendas, gera os CSVs "Lead WhatsApp" e "Venda WhatsApp" e acompanha backup e sincronização de gasto. Também analisa o atendimento de cada loja: tempo de resposta, conversas sem resposta, follow-up e, se a loja autorizar, a leitura das conversas com texto e áudio.

Stack: Node 22+ · Fastify · HTMX · Next.js (o painel da loja, em `web/`) · SQLite (Drizzle ORM) · Caddy · Docker Compose.

## Rodar localmente

```bash
npm install
npm run web:install           # o Next tem pacote próprio, em web/
cp .env.example .env          # para testar local, só IP_HASH_SECRET já basta
npm run cli -- create-client --name "Cliente Teste"
npm run cli -- create-user --username admin --role admin
npm run cli -- create-user --username loja --role client --client 1
npm run dev                    # http://localhost:3000
npm test
```

O `npm run dev` sobe só o Fastify, que não serve `/painel`. Para backend e telas do Next juntos, com recarga automática, use o compose de desenvolvimento (não lê o `.env` e tem banco próprio):

```bash
docker compose -f docker-compose.dev.yml up -d --build   # http://localhost:3000
docker compose -f docker-compose.dev.yml exec app npx tsx src/cli.ts create-client --name "Cliente Teste"
docker compose -f docker-compose.dev.yml exec app npx tsx src/cli.ts create-user --username admin --role admin
docker compose -f docker-compose.dev.yml exec app npx tsx src/cli.ts create-user --username loja --role client --client 1
docker compose -f docker-compose.dev.yml logs -f
docker compose -f docker-compose.dev.yml down            # com -v, apaga também o banco
```

Depois de mudar dependências, instale dentro do container, sem rebuild: `docker compose -f docker-compose.dev.yml exec web npm ci --ignore-scripts --prefix web` e `restart web` (para as da raiz: `exec app npm ci --ignore-scripts` e `restart app web`). `npm run test:web` testa as telas do Next (pede `npx playwright install chromium` uma vez, e Docker).

## Deploy na VPS (Locaweb)

1. **DNS:** registro A `track.seudominio.com.br` → IP da VPS.
2. **VPS:** instale Docker e o plugin Compose; libere as portas 80 e 443.
3. **Código e configuração:**
   ```bash
   git clone <repo> tracelead && cd tracelead
   cp .env.example .env && nano .env    # TRACK_DOMAIN, BASE_URL, IP_HASH_SECRET e INTERNAL_API_TOKEN (openssl rand -hex 32)
   docker compose up -d --build
   ```
   O Caddy emite o certificado HTTPS sozinho na primeira requisição.
4. **Cliente e usuários** (dentro do container, a CLI é `node dist/cli.js`):
   ```bash
   docker compose exec app node dist/cli.js create-client --name "Nome do cliente"
   docker compose exec app node dist/cli.js create-user --username admin --role admin
   docker compose exec app node dist/cli.js create-user --username loja --role client --client 1
   ```
   Sem `--password`, a senha é gerada e mostrada uma vez. Para trocar: `set-password --username loja`.
5. **Monitoramento:** no UptimeRobot, crie um monitor HTTP(S) para `https://track.seudominio.com.br/health` a cada 5 minutos.

### Atualizar

São três serviços: `app` (o worker: WhatsApp, jobs, banco e as telas do Fastify), `web` (o Next) e `caddy`. O worker é quem aplica as migrações do banco, ao iniciar; o Next não migra. Por isso a ordem é o worker, com a migração, antes do Next:

```bash
git pull
docker compose build                              # monta as duas imagens, sem parar nada
docker compose up -d --wait app                   # 1. worker: migra o banco e fica saudável
docker compose up -d --no-deps web                # 2. Next
docker compose up -d --no-deps --force-recreate caddy   # só quando o Caddyfile mudou
```

Quando a mudança é só do Next (nada em `drizzle/` nem no worker), recrie só ele, sem reiniciar o worker nem derrubar o WhatsApp:

```bash
docker compose up -d --no-deps --build web
```

**Primeira publicação com o Next:** antes de tudo, acrescente `INTERNAL_API_TOKEN` ao `.env` (`openssl rand -hex 32`); sem ele o Compose recusa qualquer comando. Faça um backup do banco. Escolha um horário calmo: entre o passo 1 e a recriação do Caddy, `/painel` fica fora do ar, porque o worker novo já não o serve. Rode os comandos acima, o do Caddy incluído, e confira `/painel` com um usuário de loja. A porta 3001, da API interna, nunca deve ser publicada. O Next é mais um processo na VPS (cerca de 100 MiB em teste com pouco uso): confira a memória livre.

## WhatsApp

Cada cliente tem um modo de conexão (`clients.whatsapp_mode`). O padrão para clientes novos é `baileys`.

### Baileys (padrão): a loja conecta por código ou por QR code

1. A loja entra no painel e abre **WhatsApp** (`/painel/whatsapp`), ao lado do título da lista de contatos.
2. **Pelo celular, sem computador:** digita o número do WhatsApp com DDD, toca em **Receber código** e, no WhatsApp, vai em *Aparelhos conectados → Conectar um aparelho → Conectar com número de telefone* e digita o código de 8 caracteres que o painel mostra (**Copiar código** ajuda). O código vale por 2 minutos; depois aparece **Receber novo código**.
3. **Pelo computador:** toca em **Conectar com QR code**, e no celular vai em *WhatsApp → Aparelhos conectados → Conectar um aparelho* e aponta a câmera para o QR. O QR vale por 2 minutos; depois a loja pede outro.
4. Pronto: o painel mostra **Conectado** e o número. A conexão volta sozinha depois de um deploy ou queda de rede. Se a loja remover o aparelho pelo celular, aparece **Desconectado** e é preciso conectar de novo, por código ou por QR.
5. O gestor vê o estado em Admin → Sistema e pode **Desconectar**.

O número digitado serve só para pedir o código: não é guardado, e nem ele nem o código vão para log, CSV ou relatório. Um código que expira ou é recusado apaga o login incompleto, e um reinício do servidor nesse meio tempo não o reabre.

O TraceLead só recebe mensagens: não envia nada, não aparece como online e ignora grupos, status e conversas antigas.

`BAILEYS_MAX_SESSIONS` (padrão 5) limita quantas lojas ficam conectadas ao mesmo tempo no processo.

**Atenção:**
- O Baileys é uma biblioteca **não oficial** (simula o WhatsApp Web) e usa a versão `7.0.0-rc14`, ainda candidata a lançamento. O WhatsApp pode mudar o protocolo e derrubar as conexões até a biblioteca ser atualizada, e o uso não oficial pode levar ao **banimento do número da loja**.
- O login do WhatsApp fica na tabela `whatsapp_auth` do banco, então **quem tiver uma cópia do banco ou do backup pode se passar pelo aparelho conectado**. Trate o backup como segredo.
- A dependência `libsignal` do Baileys é GPL-3.0. O app roda só na sua VPS e não é distribuído; se isso mudar, peça uma revisão jurídica.
- O mapeamento entre o ID interno (LID) e o telefone vem do próprio WhatsApp. Se uma mensagem chegar sem telefone resolvido, ela é ignorada e o log registra `lid-sem-telefone`.

### Cloud API da Meta (modo `cloud`, desligado por padrão)

Para um cliente usar a Cloud API: `docker compose exec app node dist/cli.js update-client --id 1 --whatsapp-mode cloud` (a sessão Baileys dele é encerrada em até 1 minuto). Clientes que já tinham Phone number ID viraram `cloud` na migração. Depois:

1. Em developers.facebook.com, crie um app do tipo Business com o produto WhatsApp e conecte o número do cliente pelo fluxo de **coexistência** (o número continua no app WhatsApp Business).
2. Em WhatsApp → Configuração → Webhook:
   - URL de callback: `https://track.seudominio.com.br/webhook`
   - Verify token: o mesmo valor de `META_VERIFY_TOKEN` no `.env`
   - Assine o campo **messages**.
3. Copie o **App secret** (Configurações → Básico) para `META_APP_SECRET`.
4. Copie o **Phone number ID** do número e cadastre:
   `docker compose exec app node dist/cli.js update-client --id 1 --phone-number-id <ID>`
5. `docker compose up -d` para recarregar o `.env`. Em Admin → Sistema aparece o que está faltando.

O webhook só processa clientes em modo `cloud`; para voltar ao QR: `update-client --id 1 --whatsapp-mode baileys`.

## Google Ads

**Conversões (upload manual no MVP):**
1. Em Metas → Conversões, crie duas ações do tipo *Importação → cliques de anúncios*: **Lead WhatsApp** (sem valor) e **Venda WhatsApp** (com valor). Os nomes precisam ser iguais a `CONVERSION_NAME_LEAD` e `CONVERSION_NAME_VENDA`.
2. Em Admin → Exportações, gere o arquivo, baixe, importe na Central de dados (Data Manager) e marque como importado.
3. Antes do primeiro envio, compare o CSV com o modelo que o próprio Google Ads oferece para download (colunas e formato de data e fuso).

**Gasto por campanha (API):**
1. Na sua conta de administrador (MCC), em Ferramentas → Central da API, peça o **developer token** com acesso a contas reais. A aprovação pode levar dias.
2. No Google Cloud Console, ative a Google Ads API e crie um **ID do cliente OAuth do tipo "App para computador"**. Copie o ID e o secret para `GOOGLE_ADS_CLIENT_ID` / `GOOGLE_ADS_CLIENT_SECRET`.
3. Na sua máquina (precisa de navegador): `npm run cli -- google-auth`. Copie o `GOOGLE_ADS_REFRESH_TOKEN` gerado para o `.env` da VPS.
4. `GOOGLE_ADS_LOGIN_CUSTOMER_ID` = ID da MCC (se você acessa a conta do cliente por ela).
5. Cadastre o ID da conta do cliente: `update-client --id 1 --ads-customer-id 123-456-7890`.
6. Em Admin → Sistema, use "Sincronizar agora" para testar. Depois roda sozinho todo dia às 6h e relê os últimos 7 dias. Também liga cada `gclid` à campanha (via `click_view`), o que dá a campanha certa no relatório mesmo sem UTM.

A versão da API fica em `GOOGLE_ADS_API_VERSION` (padrão `v25`); o Google desliga versões antigas cerca de um ano após o lançamento.

## Site do cliente

Copie o snippet de Admin → Sistema e cole antes do `</body>` em todas as páginas:

```html
<script src="https://track.seudominio.com.br/t.js" data-client="CHAVE_DO_CLIENTE" async></script>
```

Os links existentes para `wa.me` e `api.whatsapp.com` passam a ser rastreados sozinhos. O texto já presente no link é mantido; se não houver, entra a mensagem padrão (mude com `data-message="..."`).

## Análise de atendimento

Cada loja tem um modo, escolhido em **Sistema → Análise de conversas** (`/admin/c/:id/sistema`):

- **Desligado** (padrão): nada das conversas é registrado.
- **Só horários**: registra quem falou (cliente ou loja) e quando, de todas as conversas, também as que não vieram de um anúncio (indicação, quem passou na frente). Sem texto e sem áudio. Alimenta a tela **Atendimento** (faixas de tempo da primeira resposta, sem resposta, parada, follow-up, cruzados com origem, campanha e venda). O horário comercial é configurável na mesma tela (padrão segunda a sábado, 8h às 18h).
- **Conteúdo**: além dos horários, guarda o texto e o áudio das mensagens. Exige marcar que a loja autorizou (o sistema registra quem marcou e quando) e a variável `CONVERSATION_KEY`.

No modo Conteúdo o gestor lê as conversas em **Conversas**, preenche a **ficha de leitura** e vê o resumo em **Leituras**. Só o `/admin` mostra texto e áudio; `/painel`, CSVs, relatórios e logs nunca.

**Chave.** `CONVERSATION_KEY` são 64 caracteres hexadecimais (`openssl rand -hex 32`). Texto e áudio são criptografados com AES-256-GCM. Guarde uma cópia da chave fora do servidor. Trocar a chave deixa o conteúdo guardado ilegível ("Conteúdo ilegível") até a retenção apagá-lo. Sem a chave o modo Conteúdo não liga.

**Onde fica.** O texto vai para `data/conversations.db` e os áudios para `data/audio/<loja>/`, nunca para o `tracker.db`. Os dois ficam **fora do backup**, e o app recusa subir se `CONVERSATIONS_DB_PATH` ou `AUDIO_DIR` apontarem para dentro de `BACKUP_DIR`. Os horários e as fichas ficam no `tracker.db` e vão no backup.

**Conversas de antes de ligar o modo (uso pontual).** Por padrão o app nunca puxa conversas antigas. Para analisar leads que chegaram antes da funcionalidade, defina `CONVERSATION_BACKFILL_FROM` e `CONVERSATION_BACKFILL_UNTIL` (datas `AAAA-MM-DD`, no fuso da loja, as duas incluídas) e reinicie. Enquanto estiverem definidas, na primeira mensagem nova de um contato que chegou nessa janela e ainda não tem conversa registrada, o app pede ao celular da loja as mensagens anteriores e grava as que vieram desde o início da janela. Só vale para loja em Conteúdo. Contato que não escrever de novo não tem âncora, então não vem; o celular precisa estar online; áudio antigo costuma falhar. Sem resposta do celular, o log registra `passado-sem-resposta`. Depois de recuperar, **apague as duas variáveis** e reinicie.

**Retenção.** Todo dia às 4h o job `retention` apaga o texto e os áudios das conversas sem mensagem há 60 dias. Horários, remetentes, tipos e fichas continuam. O resultado aparece em Sistema. Baixar uma loja de Conteúdo para outro modo, com confirmação, apaga na hora todo o texto e áudio dela.

**Limpar e ignorar.** Na tela da conversa, **Limpar conversa** apaga texto e áudio e mantém horários e ficha; **Ignorar contato** (também na lista de contatos) apaga tudo da conversa. Nos dois casos o número deixa de ser registrado para sempre e nada muda em contatos, funil, vendas e exportações. Não há como desfazer.

**Atenção com snapshots.** Como `conversations.db` e `audio/` não entram no backup do app, um snapshot do volume Docker (`app_data`) da VPS os levaria junto. O conteúdo vai criptografado, mas o snapshot também pode levar o `.env` com a chave se ele estiver no mesmo servidor: trate snapshots como dado sensível.

## Alerta de lead sem resposta

Avisa quando um lead em aberto passa do prazo sem resposta da loja. Vale para o primeiro contato e para o meio da conversa. Funciona só em loja ativa, conectada por QR code (Baileys) e com a análise em **Só horários** ou **Conteúdo**: sem ela, ou na Cloud API, não há como saber se a loja respondeu.

- **Prazo:** 30 minutos do horário comercial da loja. O gestor muda em **Sistema → Análise de conversas**, de 5 a 480.
- **Na loja:** bloco **Sem resposta** no topo de Contatos e a quantidade no menu. **Não precisa responder** tira o lead até ele escrever de novo. Quem ninguém respondeu sai 7 dias depois da última mensagem.
- **Som e notificação:** em cada aparelho, use **Ativar alertas** e permita as notificações. Cada espera avisa uma vez por navegador. Som e notificação podem ser desligados ali.
- **Gestor:** a página **Sem resposta** do `/admin` junta todas as lojas, sem som.
- **Resultados:** mostra **Esperas acima do prazo** do período e **Não comprou**. Mudar o prazo ou o horário comercial recalcula também os dias passados.

**Limites:**
- O aviso só chega com o TraceLead aberto (pode estar minimizado). Não há push com ele fechado.
- Notificações exigem HTTPS (ou `localhost`).
- Em aba escondida o navegador pode atrasar a consulta (cerca de 1 por minuto). A economia de memória pode congelar ou descartar a aba; deixe o site fora dela, ou instale o painel como app.
- Depois de recarregar, o navegador pode segurar o som até um toque na página. A tela avisa, e a notificação usa o som do Windows nesse intervalo.
- Com o WhatsApp desconectado o painel não avisa, porque a resposta da loja não chegaria.
- No iPhone o comportamento não foi testado.

## Backup

Todo dia às 3h é gravada uma cópia do banco principal em `/app/data/backups` (volume `app_data`), mantendo as últimas `BACKUP_KEEP`. O texto e os áudios das conversas não entram nela (veja [Análise de atendimento](#análise-de-atendimento)). Para mandar para fora da VPS, configure um remote do rclone por variáveis no `.env` (exemplo no `.env.example`) e `RCLONE_REMOTE`.

Restaurar: pare o app, troque `/app/data/tracker.db` pelo arquivo de backup e suba de novo.

## Postgres no futuro

O schema (`src/db/schema.ts`) usa só tipos portáveis: PKs explícitas, timestamps em epoch ms e `client_id` em todas as tabelas. Para migrar, reescreva o schema com `drizzle-orm/pg-core` (timestamps como `bigint`), troque o driver em `src/db/client.ts` e copie os dados. As consultas já usam `await`. Os poucos blocos `db.transaction` síncronos (específicos do SQLite) viram `async`.
