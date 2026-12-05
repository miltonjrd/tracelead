import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from '../db/client.js';
import { conversationAudio } from '../services/conversationView.js';
import type { ContentStore } from '../services/conversations/contentStore.js';
import { adminKit } from './adminKit.js';
import { requireRole } from './auth.js';

type Req = FastifyRequest<{ Params: { cid: string } }>;

// The conversation screens are Next's; the audio stays here, which has the key, `Range` and `no-store`.
export async function conversationRoutes(app: FastifyInstance, opts: { db: Db; contentStore?: ContentStore | null }) {
  const { db } = opts;
  const store = opts.contentStore ?? null;
  app.addHook('preHandler', requireRole('admin'));
  const { loadClient } = adminKit(db);

  // The decrypted audio goes straight to the response: no file on disk and nothing for the browser to keep.
  app.get('/admin/c/:cid/conversas/:id/audio/:msgId', async (req: FastifyRequest<{ Params: { cid: string; id: string; msgId: string }; Headers: { range?: string } }>, reply) => {
    const client = await loadClient(req as unknown as Req, reply);
    if (!client) return;
    const audio = await conversationAudio(db, store, client, Number(req.params.id), Number(req.params.msgId));
    if (audio === null) return reply.code(404).send('Áudio não encontrado');
    if (audio === 'ilegivel') return reply.code(422).send('Conteúdo ilegível');
    const { bytes, mime } = audio;
    reply.header('Cache-Control', 'no-store').header('Content-Type', mime).header('Accept-Ranges', 'bytes').header('Content-Disposition', 'inline');
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
      if (start > end || start >= bytes.length) return reply.code(416).header('Content-Range', `bytes */${bytes.length}`).send();
      return reply.code(206).header('Content-Range', `bytes ${start}-${end}/${bytes.length}`).send(bytes.subarray(start, end + 1));
    }
    return reply.send(bytes);
  });
}
