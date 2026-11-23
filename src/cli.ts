import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.js';
import { openDb } from './db/client.js';
import { clients } from './db/schema.js';
import { eq } from 'drizzle-orm';
import { resolveGoogleAds, saveGoogleAdsSettings } from './services/googleAdsSettings.js';
import { fromLocal } from './lib/time.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openContentStore } from './services/conversations/contentStore.js';
import { exportTranscript } from './services/conversations/transcript.js';
import { purgeStaleContacts } from './services/purgeStale.js';
import { createClient, createUser, generatePassword, setPassword, updateClient } from './services/accounts.js';

const HELP = `Uso: npm run cli -- <comando> [opções]

  create-client  --name <nome> [--tz America/Sao_Paulo] [--ads-customer-id 123-456-7890]
                 [--phone-number-id <id do número na Cloud API>] [--whatsapp-mode baileys|cloud]
  update-client  --id <n> [--name] [--tz] [--ads-customer-id] [--phone-number-id] [--whatsapp-mode baileys|cloud]
  list-clients
  create-user    --username <u> --role admin|client [--client <id>] [--password <senha>]
  set-password   --username <u> [--password <senha>]
  purge-old-contacts --client <id> [--before AAAA-MM-DD] [--apply]
                 apaga contatos antigos sem trabalho (sem clique, venda, etapa do funil ou exportação) cuja
                 última mensagem é anterior à data (sem --before, de qualquer data). Sem --apply só mostra quantos seriam apagados
  export-conversations --client <id> [--days 3] [--out arquivo.txt] [--audio-dir pasta]
                 imprime as conversas dos últimos N dias, decifradas, para ler. Sem --out vai para a tela.
                 Com --audio-dir grava os áudios decifrados (.ogg) e cita o arquivo no texto.
                 ATENÇÃO: o arquivo sai em texto puro; apague depois de ler.
  google-auth    [--id <cliente>] [--port 8085]   gera o refresh token do Google Ads. Com --id, usa o OAuth
                 client do cliente (ou o do .env) e salva o token nele; sem --id, imprime o GOOGLE_ADS_REFRESH_TOKEN

Sem --password, uma senha aleatória é gerada e mostrada uma vez.`;

const [command, ...rest] = process.argv.slice(2);
const { values: args } = parseArgs({
  args: rest,
  options: {
    name: { type: 'string' },
    id: { type: 'string' },
    tz: { type: 'string' },
    'ads-customer-id': { type: 'string' },
    'phone-number-id': { type: 'string' },
    'whatsapp-mode': { type: 'string' },
    username: { type: 'string' },
    role: { type: 'string' },
    client: { type: 'string' },
    password: { type: 'string' },
    port: { type: 'string' },
    before: { type: 'string' },
    apply: { type: 'boolean' },
    days: { type: 'string' },
    out: { type: 'string' },
    'audio-dir': { type: 'string' },
  },
});

function need(name: keyof typeof args): string {
  const v = args[name];
  if (typeof v !== 'string' || !v) throw new Error(`Falta --${name}`);
  return v;
}

const config = loadConfig();

async function googleAuth(): Promise<void> {
  const db = args.id ? openDb(config.databasePath) : null;
  const client = db ? await db.query.clients.findFirst({ where: eq(clients.id, Number(args.id)) }) : null;
  if (db && !client) throw new Error(`Cliente ${args.id} não existe`);
  const { clientId, clientSecret } = client ? resolveGoogleAds(config, client) : config.googleAds;
  if (!clientId || !clientSecret) throw new Error('Defina o OAuth client ID/secret (no cliente ou GOOGLE_ADS_CLIENT_ID/SECRET no .env)');
  const port = Number(args.port ?? 8085);
  const redirectUri = `http://localhost:${port}/callback`;
  const state = randomBytes(16).toString('hex');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/adwords',
    access_type: 'offline',
    prompt: 'consent',
    state,
  }).toString();

  console.log(`Abra no navegador e autorize com a conta que acessa o Google Ads:\n\n${url}\n`);
  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? '/', redirectUri);
      if (u.pathname !== '/callback') return void res.writeHead(404).end();
      const got = u.searchParams.get('code');
      const ok = got && u.searchParams.get('state') === state;
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(ok ? 'Pronto, pode fechar esta aba e voltar ao terminal.' : 'Falhou: autorização negada ou state inválido.');
      server.close();
      ok ? resolve(got) : reject(new Error(u.searchParams.get('error') ?? 'state inválido'));
    });
    server.listen(port, 'localhost');
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }).toString(),
  });
  const data = (await res.json()) as { refresh_token?: string; error_description?: string };
  if (!data.refresh_token) throw new Error(`Sem refresh token: ${data.error_description ?? res.status}`);
  if (client && db) {
    await saveGoogleAdsSettings(db, client.id, {
      refreshToken: data.refresh_token,
      clientId: client.googleAdsClientId ?? '',
      loginCustomerId: client.googleAdsLoginCustomerId ?? '',
      conversionNameLead: client.conversionNameLead ?? '',
      conversionNameVenda: client.conversionNameVenda ?? '',
    });
    console.log(`Refresh token salvo no cliente ${client.id} (${client.name}).`);
    return;
  }
  console.log(`Coloque no .env:\n\nGOOGLE_ADS_REFRESH_TOKEN=${data.refresh_token}\n`);
}

async function main(): Promise<void> {
  if (command === 'google-auth') return googleAuth();
  if (!command || command === 'help') return console.log(HELP);

  const db = openDb(config.databasePath);
  try {
    switch (command) {
      case 'create-client': {
        const c = await createClient(db, {
          name: need('name'),
          timezone: args.tz,
          googleAdsCustomerId: args['ads-customer-id'],
          whatsappPhoneNumberId: args['phone-number-id'],
          whatsappMode: args['whatsapp-mode'],
        });
        console.log(`Cliente ${c.id} criado: ${c.name}\n\nSnippet para o site:\n<script src="${config.baseUrl}/t.js" data-client="${c.publicKey}" async></script>`);
        break;
      }
      case 'update-client': {
        const c = await updateClient(db, Number(need('id')), {
          name: args.name,
          timezone: args.tz,
          googleAdsCustomerId: args['ads-customer-id'],
          whatsappPhoneNumberId: args['phone-number-id'],
          whatsappMode: args['whatsapp-mode'],
        });
        console.log(`Cliente ${c.id} atualizado:`, c);
        break;
      }
      case 'list-clients':
        console.table(await db.select().from(clients));
        break;
      case 'create-user': {
        const role = need('role');
        if (role !== 'admin' && role !== 'client') throw new Error('--role deve ser admin ou client');
        const password = args.password ?? generatePassword();
        const u = await createUser(db, {
          username: need('username'),
          password,
          role,
          clientId: args.client ? Number(args.client) : null,
          mustChangePassword: role === 'client' && !args.password,
        });
        console.log(`Usuário ${u.username} (${u.role}) criado.${args.password ? '' : `\nSenha: ${password}`}`);
        break;
      }
      case 'set-password': {
        const password = args.password ?? generatePassword();
        await setPassword(db, need('username'), password, !args.password);
        console.log(`Senha alterada; sessões abertas foram encerradas.${args.password ? '' : `\nNova senha: ${password}`}`);
        break;
      }
      case 'purge-old-contacts': {
        const before = args.before ?? null;
        if (before !== null && !/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new Error('--before deve ser AAAA-MM-DD');
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(need('client'))) });
        if (!client) throw new Error(`Cliente ${args.client} não existe`);
        // Midnight of that day in the client's timezone.
        const cutoff = before === null ? null : fromLocal(before, client.timezone);
        const r = await purgeStaleContacts(db, client.id, cutoff, Boolean(args.apply));
        console.log(`${client.name}: ${r.total} contatos; ${r.matched} se encaixam (${before === null ? 'qualquer data' : `última mensagem antes de ${before}`}, sem clique/venda/etapa/exportação).`);
        console.log(args.apply ? `${r.deleted} apagados.` : 'Simulação: nada foi apagado. Rode de novo com --apply (faça backup do banco antes).');
        break;
      }
      case 'export-conversations': {
        const client = await db.query.clients.findFirst({ where: eq(clients.id, Number(need('client'))) });
        if (!client) throw new Error(`Cliente ${args.client} não existe`);
        const days = Number(args.days ?? 3);
        if (!Number.isFinite(days) || days <= 0) throw new Error('--days deve ser um número maior que zero');
        if (!config.conversation.key) throw new Error('Falta a CONVERSATION_KEY no .env: sem ela não há como ler o conteúdo');
        const store = openContentStore({ dbPath: config.conversation.dbPath, audioDir: config.conversation.audioDir, key: config.conversation.key });
        try {
          const audioDir = args['audio-dir'];
          if (audioDir) mkdirSync(audioDir, { recursive: true });
          const r = await exportTranscript(db, store, client, Date.now() - days * 24 * 60 * 60 * 1000, audioDir
            ? (cid, mid, bytes) => {
                const file = join(audioDir, `conversa${cid}-msg${mid}.ogg`);
                writeFileSync(file, bytes, { mode: 0o600 });
                return file;
              }
            : undefined);
          if (args.out) {
            writeFileSync(args.out, r.text, { mode: 0o600 });
            console.error(`${r.conversations} conversas gravadas em ${args.out} (texto puro: apague depois de ler).`);
          } else {
            console.log(r.text);
            console.error(`${r.conversations} conversas dos últimos ${days} dias.`);
          }
        } finally {
          store.close();
        }
        break;
      }
      default:
        console.log(HELP);
        process.exitCode = 1;
    }
  } finally {
    db.$client.close();
  }
}

main().catch((err: Error) => {
  console.error(`Erro: ${err.message}`);
  process.exit(1);
});
