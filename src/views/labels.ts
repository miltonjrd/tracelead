import type { ContactStatus, Origem, Rating } from '../db/schema.js';
import type { Situation } from '../services/conversationList.js';

export const ORIGEM_LABEL: Record<Origem, string> = {
  anuncio: 'Anúncio',
  site: 'Site',
  maps: 'Google Maps',
  indicacao: 'Indicação',
  passou_na_frente: 'Passou na frente',
  desconhecida: 'Desconhecido',
};

export const STATUS_LABEL: Record<ContactStatus, string> = {
  aberto: 'Aberto',
  vendeu: 'Vendeu',
  nao_comprou: 'Não comprou',
};

/** What the client may pick when asking "como conheceu?"; "anuncio" only comes from tracking. */
export const ORIGENS_MANUAIS: Origem[] = ['site', 'maps', 'indicacao', 'passou_na_frente', 'desconhecida'];

export const SITUATION_LABEL: Record<Situation, string> = {
  sem_resposta: 'Sem resposta da loja',
  lenta: 'Primeira resposta acima de 30 min',
  parada: 'Parada há mais de 24 h',
  followup: 'Com follow-up',
};
export const QUALITY_LABEL = { bom: 'Lead bom', medio: 'Lead médio', ruim: 'Lead ruim' } as const;
export const KIND_LABEL = { texto: 'Texto', audio: 'Áudio', imagem: 'Imagem', video: 'Vídeo', documento: 'Documento', figurinha: 'Figurinha', outro: 'Mensagem' } as const;
export const RATING_LABEL: Record<Rating, string> = { fez: 'Fez', parcial: 'Parcial', nao_fez: 'Não fez', na: 'Não se aplica' };

export const CONFIRMATIONS = {
  limpar: 'Limpar esta conversa? O texto e os áudios são apagados agora e as próximas mensagens deste número não serão mais registradas. Horários e ficha ficam. Isto não pode ser desfeito.',
  ignorar: 'Ignorar este contato? Texto, áudios, horários e ficha desta conversa são apagados e as próximas mensagens deste número não serão mais registradas. Isto não pode ser desfeito.',
} as const;
