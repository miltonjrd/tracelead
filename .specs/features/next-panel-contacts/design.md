# Painel de contatos no Next.js Design

**Spec**: `.specs/features/next-panel-contacts/spec.md`
**Status**: Draft

Conforma com AD-001 (o Fastify segue como worker e serve as telas ainda não migradas) e AD-003 (migração tela a tela). Não substitui nenhuma decisão ativa.

---

## Architecture Overview

A primeira pintura vem do servidor: a página lê o banco pelos serviços e entrega o HTML com os dados. Depois disso a tela é de navegador e fala com rotas JSON do próprio Next (`/painel/api/`), que chamam os mesmos serviços. As regras que mudam o que a loja vê (filtro, busca, contagem, rótulos de data, total) ficam em `src/services`, onde os testes alcançam; o Next só entrega e o navegador só desenha.

```mermaid
flowchart TD
    B[Navegador] -->|GET /painel| C[Caddy]
    C -->|/painel, /painel/api/, /painel/whatsapp, /_next/| W[Next]
    C -->|demais caminhos| F[Fastify, worker]
    W -->|proxy.ts: sessão, cookie de filtros| S[(src/services + SQLite)]
    W -->|Server Component: 1ª leitura| S
    B -->|fetch /painel/api/*| W
    W -->|API interna, 3 s| F
    B -->|GET /painel/sem-resposta, POST dispensar| F
    B -->|/static/app.css, fontes| F
```

```mermaid
sequenceDiagram
    participant N as Navegador
    participant X as Next /painel/api
    participant S as src/services
    N->>X: POST /painel/api/contatos/7/venda {valor}
    X->>X: sessão → loja; Origin = host; corpo JSON
    X->>S: markSold(loja, 7, centavos) numa transação IMMEDIATE
    S-->>X: ok (ou já vendido: sem nova venda)
    X-->>N: {mensagem, desfazer: 7}
    N->>X: GET /painel/api/contatos?filtros
    X->>S: listPanel + toPanelDto
    X-->>N: lista, marcados, totais
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --------- | -------- | ---------- |
| `listPanel`, `parsePanelQuery`, `markSold`, `markNotBought`, `reopen`, `setOrigem`, `setContactStage`, `PanelError` | `src/services/panel.ts`, `src/services/funnel.ts` | Importados pelo Next; nenhuma regra repetida |
| `overdueLeads`, `hasAlert`, `dismissWait`, `alertFeed` | `src/services/waits.ts`, `src/views/alerts.ts` | O feed segue no Fastify; ganha campos de dados |
| `resolveSession`, `storeRedirect`, `requireStore`, `proxy.ts` | `src/services/auth.ts`, `web/lib/`, `web/proxy.ts` | Sessão, redirecionamentos e renovação do cookie do spike |
| `askWorker`, `screenModel`, `UNAVAILABLE_MESSAGE` | `web/lib/worker.ts`, `web/lib/view.ts` | Chip e aviso de WhatsApp |
| `securityHeaders` | `web/lib/security.ts` | CSP com nonce |
| `app.css`, fontes, `icon.svg` | `public/`, `src/routes/static.ts` | O Next aponta para `/static/app.css?v=<hash>` servido pelo Fastify: um só arquivo de estilo para as duas partes |
| Classes e estrutura de `contactCard`, `ledgerRow`, `panelNav`, `alertBlock` | `src/views/panel.ts`, `src/views/alerts.ts` | O JSX repete as mesmas classes, para o `app.css` valer sem mudança |
| `public/alerts.js` | `public/alerts.js` | Portado para TypeScript com as mesmas chaves de armazenamento (`tl-alertas`, `tl-avisadas`) |
| Harness e testes de navegador | `test/web/harness.ts`, `test/web/*.test.ts` | Ganha um proxy Node que repete as regras do Caddy |

### Integration Points

| System | Integration Method |
| ------ | ------------------ |
| SQLite | O Next abre o banco sem migrar (spike); gravações em transação `IMMEDIATE` |
| Worker | API interna com token (spike) para o chip de WhatsApp; `GET/POST /painel/sem-resposta` pelo Caddy para os alertas |
| Caddy | Regra de caminho com maiúsculas e minúsculas: `/painel`, `/painel/api/`, `/painel/whatsapp`, `/_next/` |

---

## Components

### `src/services/panelView.ts` (novo)

- **Purpose**: Transformar o resultado de `listPanel` em dados prontos para desenhar, com os textos que a loja lê.
- **Interfaces**:
  - `toPanelDto(data: PanelData, client: Client, now: number): PanelDto` - linhas com nome, telefone formatado, origem (rótulo e se pode mudar), etapa, “Hoje, às 22:02”, “Sai da lista em 3 dias”, valor da venda, total do dia ou do período, contagens, paginação
  - `periodShortcuts(today: string): Shortcut[]`
- **Dependencies**: `src/lib/format`, `src/lib/time`, rótulos de `src/views/labels.ts`
- **Reuses**: `when`, `expiry`, `dayTotal`, `periodLabel` e `listHref` de `src/views/panel.ts`, extraídos para cá; a view do Fastify passa a importá-los de lá enquanto ela existir.

### `src/services/panel.ts` (alterado)

- **Purpose**: Contar contatos novos com a mesma regra de filtro da lista e impedir a venda dupla.
- **Interfaces**:
  - `openFilter(client, query, now): SQL` - o `where` da lista em aberto, extraído de `listPanel`
  - `countNewContacts(db, client, query, since: number, now?): Promise<number>` - contatos em aberto que casam com `openFilter` e com `firstMessageAt > since`
  - `markSold(...)` - dentro da transação, se o contato já está `vendeu`, não grava outra venda e devolve o estado atual
- **Reuses**: o `where` de `listPanel`, hoje inline.

### `web/lib/api.ts` (novo)

- **Purpose**: Porta de entrada comum das rotas `/painel/api/`.
- **Interfaces**:
  - `storeFromRequest(req): Promise<Client | Response>` - loja pela sessão, ou 401 JSON
  - `guardWrite(req): Response | null` - 403 se `Origin` falta, difere do host (`x-forwarded-host` ou `host`) ou o corpo não é `application/json`
  - `json(body, status?)` - resposta com `Cache-Control: no-store`
- **Reuses**: `resolveSession`, `storeRedirect` e `config()` de `web/lib`.

### Rotas JSON em `web/app/painel/api/`

- **Purpose**: Ler e gravar pela mesma lógica dos serviços.
- **Interfaces**:
  - `GET /painel/api/contatos?q&origem&etapa&de&ate&pagina&por` → `PanelDto`
  - `GET /painel/api/contatos/novos?q&origem&etapa&de&ate&desde` → `{ novos: number }`
  - `POST /painel/api/contatos/:id/venda` `{ valor }`, `.../nao-comprou`, `.../reabrir`, `.../etapa` `{ etapa }`, `.../origem` `{ origem }` → `{ mensagem?, desfazer?: id }` ou `{ erro }` com 422
- **Dependencies**: `web/lib/api.ts`, serviços de painel
- **Reuses**: o mapa de mensagens das ações de `src/routes/panel.ts` (“Venda de … registrada.”, “Origem atualizada.”), extraído para `src/services/panelView.ts` (`actionMessage`).

### `web/app/painel/layout.tsx` e `Shell` (novos)

- **Purpose**: Menu, contador, rodapé de usuário e carga do estilo, para toda tela do Next sob `/painel` (inclui `/painel/whatsapp`).
- **Interfaces**: `<Shell active user alert>`; lê `hasAlert` e `overdueLeads` no servidor para o primeiro contador
- **Reuses**: `panelNav`, `page()` de `src/views/layout.ts` (mesmas classes `shell`, `sidebar`, `side-nav`, `logout`); "Sair" é um `<form method="post" action="/logout">` para o Fastify.

### `web/app/painel/page.tsx` e `ContactsView` (novos)

- **Purpose**: A tela. O Server Component lê `PanelDto` e o estado do WhatsApp (3 s) e entrega `ContactsView` já preenchido.
- **Interfaces** (componentes de navegador): `ContactsView` (estado: dados, filtros, aviso, janela aberta), `FilterBar`, `ContactTable`/`ContactCard`, `Ledger`, `SaleDialog`, `OriginDialog`, `Toast`, `Pager`, `NewContactsNotice`
- **Dependencies**: `fetch` às rotas JSON; nenhum estilo em linha: janelas por `<dialog>.showModal()`, tudo por classes do `app.css`
- **Reuses**: classes e textos de `src/views/panel.ts`.

### `web/lib/filters.ts` e regra no `proxy.ts` (novos)

- **Purpose**: Lembrar os filtros, um cookie por loja (`tl-filtros-<clientId>`), sem a lista piscar.
- **Interfaces**:
  - `encodeFilters(query) / decodeFilters(cookie)` - guarda `q`, `origem`, `etapa`, `de`, `ate`, `por`; nunca a página
  - `proxy.ts`: em `GET /painel` sem nenhum parâmetro e com cookie não vazio, responde 307 para `/painel?<filtros>`
  - O navegador grava o cookie a cada mudança de filtro, inclusive vazio
- **Regra de "limpar"**: o formulário de filtros envia todos os campos, vazios incluídos; "Limpar" e o atalho "Hoje" sem outros filtros levam a `/painel?q=`, que tem parâmetro e por isso não é redirecionado
- **Reuses**: `parsePanelQuery` valida o cookie (etapa excluída ou valor inválido é ignorado, o resto vale).

### `web/lib/alerts/` (novo, de `public/alerts.js`)

- **Purpose**: Consultar `/painel/sem-resposta` a cada 30 s, manter contador e bloco, tocar som e notificar uma vez por espera.
- **Interfaces**: `createAlerts(env)` com as APIs do navegador injetadas (como o original), e o componente `AlertsBlock` que desenha a lista de leads em dados
- **Reuses**: as chaves `tl-alertas` e `tl-avisadas` e a lógica de `public/alerts.js`; o teste do original (`test/alertBrowser.ts`) vira o do porte.

### Fastify: alterações no alerta

- **Purpose**: Dar ao Next os leads em dados, sem tirar o que as telas do Fastify usam.
- **Interfaces**:
  - `alertFeed(...)` ganha `leads: [{ contactId, quem, espera, ate }]`, mantendo `blockHtml` e `items`
  - `POST /painel/sem-resposta/:id/dispensar` com `Accept: application/json` devolve o feed em JSON; sem esse cabeçalho, igual a hoje

### Remoção no cutover (Fastify)

- `GET /painel` e as cinco ações `POST /painel/contatos/:id/*` saem de `src/routes/panel.ts`, com `panelPage`, `contactLists`, `contactCard`, `ledgerRow`, `avisoRegion` e o JS de `public/app.js` que só eles usam; os testes que dependiam do HTML dessa tela são trocados pelos do Next.

### Imagens e Compose

- `Dockerfile.web`: Next com `output: 'standalone'` e `outputFileTracingRoot` na raiz do repositório, sem dependências de desenvolvimento; `Dockerfile` do worker sem `next`, `react` nem `playwright`.
- `docker-compose.yml` e `Caddyfile` de produção ganham o serviço `web` e as rotas; `INTERNAL_API_TOKEN` obrigatório para o `web`.

---

## Data Models

Nenhuma tabela nova.

```typescript
interface PanelDto {
  agora: number;                       // instante da leitura; base do "desde" dos contatos novos
  pendentes: RowDto[];
  marcados: RowDto[];
  totalPendentes: number;
  pagina: number; paginas: number; porPagina: number;
  totalMarcados: { texto: string; centavos: number } | null;
  filtros: { q: string; origem: string; etapa: string; de: string; ate: string };
  etapas: { id: number; nome: string }[];
  periodo: boolean;
  semContatoAinda: boolean;
}
interface RowDto {
  id: number; titulo: string; telefone: string | null; linkWhatsApp: string;
  origem: { valor: string; rotulo: string; editavel: boolean };
  etapaId: number | null;
  quando: string; saiDaLista: string | null;   // "Hoje, às 22:02 · última: hoje, às 22:07", "Sai da lista em 3 dias"
  estado: 'aberto' | 'vendeu' | 'nao_comprou';
  venda: string | null;                // "R$ 150,00"
}
```

**Relationships**: nenhuma novidade; `RowDto` vem de `contacts` e da última linha de `sales`.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| -------------- | -------- | ----------- |
| Sessão ausente na API | 401 JSON, sem dados | O navegador leva a `/login` |
| `Origin` de outro host, sem `Origin` ou corpo que não é JSON | 403, serviço não é chamado | Mensagem de erro junto do contato |
| Valor da venda inválido | `PanelError` do serviço vira 422 `{ erro }` | “Digite o valor da venda, por exemplo 150 ou 1.250,90.” na janela aberta |
| Venda já exportada ao desfazer | `PanelError` vira 422 | “Essa venda já foi enviada ao Google Ads. Peça a correção ao gestor.” |
| Erro do servidor ou rede numa ação | Log só com loja e contato | Mensagem junto do contato; ele não aparece como marcado |
| Contato de outra loja | `requireContact` recusa; nada muda | Erro junto do contato |
| Segunda marcação de venda | `markSold` não grava de novo | A tela relê e mostra o estado atual |
| Worker sem resposta em 3 s | `askWorker` devolve `unavailable` | A lista abre normal, com “Não foi possível consultar o WhatsApp…” no lugar do chip |
| Consulta de contatos novos ou de alertas falha | Ignorada, nova tentativa no próximo ciclo | Nada muda na tela |
| Cookie de filtros inválido | `parsePanelQuery` descarta o valor | Lista abre com o que valia |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| ------- | -------------------- | ------ | ---------- |
| `markSold` não confere o estado do contato | `src/services/panel.ts:158` | Clique duplo ou duas abas gravam duas vendas, que vão ao Google Ads | Conferir o estado dentro da transação (NPC-02.11) e abri-la como `IMMEDIATE` |
| Dois processos gravam no mesmo banco com transação adiada | `src/db/client.ts:13-15` | Segunda gravação pode falhar com `SQLITE_BUSY_SNAPSHOT` em vez de esperar | Transação `IMMEDIATE` nas gravações do painel; teste com 100 pedidos repetidos (já há `busy_timeout`) |
| Rotas JSON não têm a checagem de `Origin` que as Server Actions trazem | `web/app/painel/api/` (novo) | Pedido de outro site com o cookie `sid` (`SameSite=Lax`) | `guardWrite`: `Origin` igual ao host e corpo `application/json`, que um formulário de outro site não envia |
| Lista só pelo navegador piscaria vazia | `web/app/painel/page.tsx` (novo) | Primeira pintura sem contatos | A primeira leitura vai no HTML; a API só atualiza |
| Estilo em linha é bloqueado pela CSP (`style-src 'self'`) | `web/lib/security.ts` | Qualquer `style={{}}` ou biblioteca que injeta estilo quebra | Só classes do `app.css`; teste de violações no navegador (NPC-07.5) |
| O `app.css` só existe no Fastify | `src/routes/static.ts` | Teste do Next sozinho não carrega o estilo nem as fontes | Proxy Node no harness repete as regras do Caddy |
| Menu duplicado em duas implementações | `src/views/panel.ts:41` e `Shell` | Divergência de item, ordem ou endereço | Teste que lê o menu das duas partes e compara (NPC-05.3) |
| A tela de WhatsApp do spike não tem estilo | `web/app/painel/whatsapp/status.tsx` | Menu pronto com corpo cru | Só ganha o `Shell`; o corpo entra com as demais telas (fora da etapa) |
| `output: 'standalone'` com importação fora de `web/` não foi provado | `web/next.config.ts` | Imagem sem os arquivos de `src/` | `outputFileTracingRoot` na raiz, testado na T de imagem antes de seguir |
| Teste de 100 pedidos no mesmo contato depende de tempo | `test/web/` (novo) | Teste instável | Contar vendas no banco, sem medir tempo |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| -------- | ------ | --------- |
| Primeira pintura | No HTML, pelo Server Component | A lista não pisca vazia; a API JSON só atualiza |
| CSS | Link para `/static/app.css?v=<hash>` do Fastify | Um só arquivo para as duas partes: o visual não diverge e não há risco do empacotamento do Next com `url()` das fontes |
| Filtros lembrados | Cookie por loja, lido no `proxy.ts` | Redireciona antes de pintar, sem piscar; localStorage só seria lido depois |
| Contato novo | `firstMessageAt > desde`, com `desde` = instante da leitura | A lista lida não contém esses contatos; sem estado novo no banco |
| Alertas | Feed segue no Fastify | As telas do Fastify precisam dele; o Next consome o mesmo contrato com campos a mais |
| Teste de aparência | Capturas da spec, retiradas por navegador na largura delas, e o subagente de telas | A tela depende da hora; não há comparação de pixels |
