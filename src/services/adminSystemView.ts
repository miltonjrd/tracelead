// What "Exportações" and "Sistema" show and what their buttons do, with the sentences the admin reads,
// for both servers. A saved Google Ads secret leaves here only as "there is one".
import type { Config } from '../config.js';
import type { Db } from '../db/client.js';
import { CONVERSATION_MODES, type Client, type ConversationMode } from '../db/schema.js';
import { recentRuns } from '../jobs/runs.js';
import { hoursFromColumn } from '../lib/businessHours.js';
import { formatMoney, formatPhone } from '../lib/format.js';
import { siteSnippet } from './adminActions.js';
import { dateTime, type LojaDto } from './adminView.js';
import { updateClient } from './accounts.js';
import { connectionHealth, healthText } from './connectionHealth.js';
import type { ContentStore } from './conversations/contentStore.js';
import { hoursFromForm, recordingSummary, saveConversationSettings, SETTINGS_ERRORS } from './conversations/settings.js';
import { createExportFile, exportStats, listExportFiles, markFileImported, type ExportTipo } from './exports.js';
import { clearGoogleAdsSettings, clientGoogleAdsConfigured, ownGoogleAds, resolveConversionNames, saveGoogleAdsSettings } from './googleAdsSettings.js';
import type { SessionStatus, WhatsAppSessions } from './whatsappSessions.js';

export const SYSTEM_MESSAGES = {
  arquivo: 'Arquivo gerado. Baixe e envie no Google Ads.',
  vazio: 'Não há nada pronto para exportar.',
  importado: 'Arquivo marcado como importado.',
  job: 'Concluído. Veja o resultado na tabela.',
  jobErro: 'Falhou. Veja o detalhe na tabela.',
  whatsappDesconectado: 'WhatsApp desconectado.',
  googleAdsSalvo: 'Configuração do Google Ads salva.',
  googleAdsLimpo: 'Configuração própria removida; o cliente volta a usar o padrão do servidor.',
  conversasSalvas: 'Análise de conversas salva. O novo modo vale para as mensagens a partir de agora.',
  conversasApagadas: 'Análise de conversas salva. O texto e os áudios guardados desta loja foram apagados.',
} as const;

const loja = (c: Client): LojaDto => ({ id: c.id, nome: c.name });

// ---- exports ----

export interface ExportsDto {
  loja: LojaDto;
  /** "Gerar arquivo" is disabled when `prontos` is zero. */
  caixas: { tipo: ExportTipo; titulo: string; prontos: number; texto: string }[];
  semIdentificador: string | null;
  /** Why some sales are not in the file: their value is R$ 0,01. */
  semPreco: string | null;
  /** The CSV of a file is at `href`, served by Fastify. */
  arquivos: { arquivo: string; href: string; tipo: string; linhas: number; valor: string; gerado: string; status: string; importado: boolean }[];
}

export async function exportsView(db: Db, config: Config, client: Client, now = Date.now()): Promise<ExportsDto> {
  const stats = exportStats(db, client.id, now);
  const names = resolveConversionNames(config, client);
  const box = (tipo: ExportTipo, titulo: string) => {
    const { prontos, foraDoPrazo } = stats[tipo];
    const late = foraDoPrazo ? `; ${foraDoPrazo} com clique há mais de 90 dias (o Ads recusa)` : '';
    return { tipo, titulo, prontos, texto: `prontos para enviar como “${names[tipo]}”${late}` };
  };
  const n = stats.anuncioSemIdentificador;
  const semPreco = stats.vendasSemPreco;
  return {
    loja: loja(client),
    caixas: [box('lead', 'Leads'), box('venda', 'Vendas')],
    semIdentificador: n
      ? `${n} contato(s) de anúncio chegaram sem identificador de clique (gclid, gbraid ou wbraid). Eles aparecem no relatório, mas não entram no arquivo.`
      : null,
    semPreco: semPreco
      ? `${semPreco} venda(s) com valor de R$ 0,01 ficaram fora do arquivo: esse valor indica um teste ou uma venda sem preço. Corrija o valor em Vendas para exportar.`
      : null,
    arquivos: (await listExportFiles(db, client.id)).map((f) => ({
      arquivo: f.arquivo,
      href: `/admin/c/${client.id}/exportacoes/${encodeURIComponent(f.arquivo)}`,
      tipo: f.tipo === 'lead' ? 'Lead' : 'Venda',
      linhas: f.linhas,
      valor: f.tipo === 'venda' ? formatMoney(f.valorCentavos, client.currency) : '—',
      gerado: dateTime(f.exportadoEm, client),
      status: f.importado ? 'Importado' : 'Aguardando upload',
      importado: Boolean(f.importado),
    })),
  };
}

/** "Gerar arquivo": null for a kind that does not exist. Nothing ready creates no file. */
export function generateExport(db: Db, client: Client, tipo: unknown): { chave: 'arquivo' | 'vazio'; mensagem: string } | null {
  if (tipo !== 'lead' && tipo !== 'venda') return null;
  const chave = createExportFile(db, client, tipo) ? 'arquivo' : 'vazio';
  return { chave, mensagem: SYSTEM_MESSAGES[chave] };
}

export async function markImported(db: Db, client: Client, arquivo: string): Promise<string> {
  await markFileImported(db, client.id, arquivo);
  return SYSTEM_MESSAGES.importado;
}

// ---- system ----

/** What only the process with the WhatsApp sessions and the conversation archive knows. */
export interface SystemConnection {
  status: SessionStatus;
  health: string[];
  /** Whether there is a CONVERSATION_KEY, without which no content is kept. */
  keyConfigured: boolean;
}

export async function systemConnection(db: Db, client: Client, sessions: WhatsAppSessions, contentStore: ContentStore | null): Promise<SystemConnection> {
  const status = sessions.status(client.id);
  const reasons = await connectionHealth(db, client, status, sessions.lastEventAt(client.id));
  return { status, health: reasons.map(healthText), keyConfigured: contentStore !== null };
}

export interface RunDto {
  quando: string;
  status: 'rodando' | 'ok' | 'erro';
  detalhe: string;
}

export type WhatsAppCardDto =
  | { modo: 'cloud'; callbackUrl: string; verifyToken: boolean; appSecret: boolean; phoneNumberId: string | null }
  | {
      modo: 'baileys';
      estado: SessionStatus['state'];
      rotulo: string;
      tom: 'ok' | 'warn' | 'error';
      telefone: string | null;
      detalhe: string | null;
      podeDesconectar: boolean;
      /** Why a "connected" WhatsApp may be deaf; empty when nothing looks wrong. */
      saude: string[];
    };

const STATE_LABEL: Record<SessionStatus['state'], { rotulo: string; tom: 'ok' | 'warn' | 'error'; detalhe?: string }> = {
  conectado: { rotulo: 'Conectado', tom: 'ok' },
  conectando: { rotulo: 'Conectando', tom: 'warn' },
  aguardando_qr: { rotulo: 'Aguardando o QR code ser escaneado', tom: 'warn' },
  aguardando_codigo: { rotulo: 'Aguardando o código ser digitado', tom: 'warn' },
  reconectando: { rotulo: 'Reconectando', tom: 'warn' },
  qr_expirado: { rotulo: 'QR expirado', tom: 'error' },
  codigo_expirado: { rotulo: 'Código expirado', tom: 'error' },
  desconectado_logout: { rotulo: 'Desconectado pelo celular', tom: 'error', detalhe: 'A loja precisa escanear o QR code de novo.' },
  substituida: { rotulo: 'Aberto em outro lugar', tom: 'error', detalhe: 'Este login do WhatsApp foi aberto por outro servidor. Conecte de novo para retomar aqui.' },
  desconectado: { rotulo: 'Desconectado', tom: 'error' },
};

const MODE_LABEL: Record<ConversationMode, { nome: string; dica: string }> = {
  off: { nome: 'Desligado', dica: 'Nada das conversas é registrado.' },
  metrics: { nome: 'Só horários', dica: 'Registra quem falou e quando, sem o texto nem o áudio. Alimenta a tela Atendimento.' },
  content: { nome: 'Conteúdo', dica: 'Também guarda o texto e o áudio, criptografados, por 60 dias. Só você lê, no admin.' },
};

/** Monday first, as people read a week; the number is the weekday of the stored hours (0 = domingo). */
const WEEK: [number, string][] = [[1, 'Segunda'], [2, 'Terça'], [3, 'Quarta'], [4, 'Quinta'], [5, 'Sexta'], [6, 'Sábado'], [0, 'Domingo']];

export interface SystemDto {
  /** Whether the store is on; turning it off and on again is done on this screen. */
  ativa: boolean;
  loja: LojaDto;
  snippet: string;
  whatsapp: WhatsAppCardDto;
  gasto: { credenciais: boolean; customerId: string | null; podeSincronizar: boolean; execucoes: RunDto[] };
  googleAds: {
    /** The values of the plain fields. The secret fields always start empty. */
    campos: { customerId: string; loginCustomerId: string; clientId: string; conversionNameLead: string; conversionNameVenda: string };
    dicas: { loginCustomerId: string; developerToken: string; clientId: string; clientSecret: string; refreshToken: string; conversionNameLead: string; conversionNameVenda: string };
    /** Which secrets this store has of its own. */
    salvos: { developerToken: boolean; clientSecret: boolean; refreshToken: boolean };
    comandoToken: string;
  };
  conversas: {
    modo: ConversationMode;
    modos: { valor: ConversationMode; nome: string; dica: string; desabilitado: boolean }[];
    semChave: string | null;
    /** The store is in "Conteúdo": the screen asks `apagar` instead of `aceite`. */
    emConteudo: boolean;
    autorizadoPor: string;
    autorizadoEm: string | null;
    /** Seven rows, Monday first; `dia` is the N of `inicio_N`, `fim_N` and `fechado_N`. */
    horario: { dia: number; nome: string; inicio: string; fim: string; fechado: boolean }[];
    semAlerta: string[];
    prazo: number;
    ultimaMensagem: string;
    audiosIndisponiveis: number;
    retencao: RunDto[];
  };
  backups: RunDto[];
}

export async function systemView(db: Db, config: Config, client: Client, connection: SystemConnection, now = Date.now()): Promise<SystemDto> {
  const runs = async (job: 'backup' | 'ad_spend' | 'retention', clientId: number | null): Promise<RunDto[]> =>
    (await recentRuns(db, job, clientId)).map((r) => ({ quando: dateTime(r.startedAt, client), status: r.status, detalhe: r.detail ?? '' }));
  const { status, keyConfigured } = connection;
  const label = STATE_LABEL[status.state];
  const configured = clientGoogleAdsConfigured(config, client);
  const own = ownGoogleAds(client);
  const names = resolveConversionNames(config, client);
  const secretHint = (saved: boolean) => (saved ? 'salvo; deixe em branco para manter' : 'usa o padrão do servidor');
  const hours = hoursFromColumn(client.businessHours);
  const summary = await recordingSummary(db, client.id, now);
  return {
    loja: loja(client),
    ativa: client.active,
    snippet: siteSnippet(config.baseUrl, client.publicKey),
    whatsapp:
      client.whatsappMode === 'cloud'
        ? {
            modo: 'cloud',
            callbackUrl: `${config.baseUrl}/webhook`,
            verifyToken: Boolean(config.meta.verifyToken),
            appSecret: Boolean(config.meta.appSecret),
            phoneNumberId: client.whatsappPhoneNumberId || null,
          }
        : {
            modo: 'baileys',
            estado: status.state,
            rotulo: label.rotulo,
            tom: label.tom,
            telefone: status.state === 'conectado' && status.phone ? formatPhone(status.phone) : null,
            detalhe: label.detalhe ?? null,
            podeDesconectar: status.state !== 'desconectado' && status.state !== 'desconectado_logout',
            saude: connection.health,
          },
    gasto: {
      credenciais: configured,
      customerId: client.googleAdsCustomerId || null,
      podeSincronizar: configured && Boolean(client.googleAdsCustomerId),
      execucoes: await runs('ad_spend', client.id),
    },
    googleAds: {
      campos: {
        customerId: client.googleAdsCustomerId ?? '',
        loginCustomerId: client.googleAdsLoginCustomerId ?? '',
        clientId: client.googleAdsClientId ?? '',
        conversionNameLead: client.conversionNameLead ?? '',
        conversionNameVenda: client.conversionNameVenda ?? '',
      },
      dicas: {
        loginCustomerId: config.googleAds.loginCustomerId || 'opcional',
        developerToken: secretHint(own.developerToken),
        clientId: config.googleAds.clientId ? 'padrão do servidor' : '',
        clientSecret: secretHint(own.clientSecret),
        refreshToken: secretHint(own.refreshToken),
        conversionNameLead: names.lead,
        conversionNameVenda: names.venda,
      },
      salvos: { developerToken: own.developerToken, clientSecret: own.clientSecret, refreshToken: own.refreshToken },
      comandoToken: `npm run cli -- google-auth --id ${client.id}`,
    },
    conversas: {
      modo: client.conversationMode,
      modos: CONVERSATION_MODES.map((m) => ({ valor: m, ...MODE_LABEL[m], desabilitado: m === 'content' && !keyConfigured })),
      semChave: keyConfigured ? null : SETTINGS_ERRORS.semChave,
      emConteudo: client.conversationMode === 'content',
      autorizadoPor: client.conversationConsentBy ?? '—',
      autorizadoEm: client.conversationConsentAt ? dateTime(client.conversationConsentAt, client) : null,
      horario: WEEK.map(([dia, nome]) => {
        const day = hours[dia];
        return { dia, nome, inicio: day?.start ?? '08:00', fim: day?.end ?? '18:00', fechado: !day };
      }),
      semAlerta: [
        client.conversationMode === 'off' ? 'Sem alerta de lead sem resposta: ligue “Só horários” ou “Conteúdo”.' : '',
        client.whatsappMode === 'cloud' ? 'Sem alerta de lead sem resposta no modo Cloud API.' : '',
      ].filter(Boolean),
      prazo: client.alertMinutes,
      ultimaMensagem: summary.lastMessageAt ? dateTime(summary.lastMessageAt, client) : 'nenhuma ainda',
      audiosIndisponiveis: summary.unavailableAudios,
      retencao: await runs('retention', null),
    },
    backups: await runs('backup', null),
  };
}

/** The fields of a form as text, whether they came urlencoded or as JSON. */
export function formFields(body: Record<string, unknown>): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(body).flatMap(([k, v]) => (typeof v === 'string' || typeof v === 'number' || v === true ? [[k, v === true ? '1' : String(v)]] : [])),
  );
}

/** "Salvar" of the conversation analysis, from the fields of its form. A refusal writes nothing. */
export async function saveAnalysisForm(
  db: Db,
  store: ContentStore | null,
  client: Client,
  fields: Record<string, string | undefined>,
  admin: { username: string },
): Promise<{ ok: true; chave: 'conversasSalvas' | 'conversasApagadas'; mensagem: string } | { ok: false; erro: string }> {
  const result = await saveConversationSettings(
    db,
    store,
    client,
    { mode: fields.modo, consent: Boolean(fields.aceite), confirmWipe: Boolean(fields.apagar), alertMinutes: fields.prazo, hours: hoursFromForm(fields) },
    admin,
  );
  if (!result.ok) return { ok: false, erro: result.error };
  const chave = result.wiped ? 'conversasApagadas' : 'conversasSalvas';
  return { ok: true, chave, mensagem: SYSTEM_MESSAGES[chave] };
}

/** Both buttons of the Google Ads form: "Salvar", and "Voltar ao padrão do servidor" when `limpar` came. */
export async function saveGoogleAdsForm(db: Db, client: Client, fields: Record<string, string | undefined>): Promise<{ chave: 'googleAdsSalvo' | 'googleAdsLimpo'; mensagem: string }> {
  const done = (chave: 'googleAdsSalvo' | 'googleAdsLimpo') => ({ chave, mensagem: SYSTEM_MESSAGES[chave] });
  if (fields.limpar) {
    await clearGoogleAdsSettings(db, client.id);
    return done('googleAdsLimpo');
  }
  const { developerToken, clientId, clientSecret, refreshToken, loginCustomerId, conversionNameLead, conversionNameVenda } = fields;
  await saveGoogleAdsSettings(db, client.id, { developerToken, clientId, clientSecret, refreshToken, loginCustomerId, conversionNameLead, conversionNameVenda });
  await updateClient(db, client.id, { googleAdsCustomerId: fields.customerId ?? '' });
  return done('googleAdsSalvo');
}
