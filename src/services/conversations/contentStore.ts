import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { decryptBytes, decryptText, encryptBytes, encryptText } from '../../lib/crypto.js';

export interface ContentStoreOptions {
  dbPath: string;
  audioDir: string;
  key: Buffer;
}

/** What `getText` and `getAudio` return when the content exists but the key cannot open it. */
export const UNREADABLE = 'ilegivel';

export interface Removed {
  rows: number;
  audios: number;
}

/**
 * Chat text and audio, kept apart from the main database and from the backup: text in its own SQLite file,
 * audio as one file per message. Everything is encrypted with the conversation key; nothing here is
 * ever copied by `runBackup`.
 */
export interface ContentStore {
  putText(clientId: number, messageId: number, text: string): void;
  getText(messageId: number): string | typeof UNREADABLE | null;
  putAudio(clientId: number, messageId: number, bytes: Buffer): void;
  getAudio(clientId: number, messageId: number): Buffer | typeof UNREADABLE | null;
  deleteMessages(messageIds: number[]): Removed;
  deleteClient(clientId: number): Removed;
  /** Removes content whose message no longer exists in the main database. */
  sweepOrphans(existingIds: Set<number>): Removed;
  close(): void;
}

function id(n: number): number {
  if (!Number.isInteger(n) || n < 0) throw new Error('id de mensagem inválido');
  return n;
}

export function openContentStore(opts: ContentStoreOptions): ContentStore {
  if (opts.dbPath !== ':memory:') mkdirSync(dirname(opts.dbPath), { recursive: true });
  mkdirSync(opts.audioDir, { recursive: true });
  const sqlite = new Database(opts.dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.exec(`CREATE TABLE IF NOT EXISTS message_contents (
    message_id INTEGER PRIMARY KEY,
    client_id INTEGER NOT NULL,
    body BLOB,
    audio_file TEXT,
    updated_at INTEGER NOT NULL
  ); CREATE INDEX IF NOT EXISTS message_contents_client_idx ON message_contents (client_id);`);

  const upsertText = sqlite.prepare(
    `INSERT INTO message_contents (message_id, client_id, body, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
  );
  const upsertAudio = sqlite.prepare(
    `INSERT INTO message_contents (message_id, client_id, audio_file, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET audio_file = excluded.audio_file, updated_at = excluded.updated_at`,
  );
  const byId = sqlite.prepare(`SELECT body, audio_file AS audioFile FROM message_contents WHERE message_id = ?`);
  const del = sqlite.prepare(`DELETE FROM message_contents WHERE message_id = ?`);
  const allIds = sqlite.prepare(`SELECT message_id AS id FROM message_contents`);

  const audioPath = (rel: string) => join(opts.audioDir, rel);

  function remove(ids: number[]): Removed {
    let rows = 0;
    let audios = 0;
    for (const messageId of ids) {
      const row = byId.get(id(messageId)) as { body: Buffer | null; audioFile: string | null } | undefined;
      if (!row) continue;
      if (row.audioFile) {
        rmSync(audioPath(row.audioFile), { force: true });
        audios++;
      }
      rows += del.run(messageId).changes;
    }
    return { rows, audios };
  }

  return {
    putText(clientId, messageId, text) {
      upsertText.run(id(messageId), clientId, encryptText(opts.key, text), Date.now());
    },
    getText(messageId) {
      const row = byId.get(id(messageId)) as { body: Buffer | null } | undefined;
      if (!row?.body) return null;
      return decryptText(opts.key, row.body) ?? UNREADABLE;
    },
    putAudio(clientId, messageId, bytes) {
      const rel = join(String(clientId), `${id(messageId)}.enc`);
      const file = audioPath(rel);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, encryptBytes(opts.key, bytes));
      renameSync(`${file}.tmp`, file);
      upsertAudio.run(messageId, clientId, rel, Date.now());
    },
    getAudio(_clientId, messageId) {
      const row = byId.get(id(messageId)) as { audioFile: string | null } | undefined;
      if (!row?.audioFile) return null;
      let blob: Buffer;
      try {
        blob = readFileSync(audioPath(row.audioFile));
      } catch {
        return null;
      }
      return decryptBytes(opts.key, blob) ?? UNREADABLE;
    },
    deleteMessages: (ids) => sqlite.transaction(() => remove(ids))(),
    deleteClient(clientId) {
      const ids = (sqlite.prepare(`SELECT message_id AS id FROM message_contents WHERE client_id = ?`).all(clientId) as { id: number }[]).map((r) => r.id);
      const removed = sqlite.transaction(() => remove(ids))();
      rmSync(join(opts.audioDir, String(clientId)), { recursive: true, force: true });
      return removed;
    },
    sweepOrphans(existingIds) {
      const orphans = (allIds.all() as { id: number }[]).map((r) => r.id).filter((n) => !existingIds.has(n));
      return sqlite.transaction(() => remove(orphans))();
    },
    close: () => sqlite.close(),
  };
}
