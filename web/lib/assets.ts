import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let css: string | undefined;

/**
 * The stylesheet is the one Fastify serves, so both parts look alike. The hash is `assetUrl`'s: the
 * first ten hex digits of the file's sha256. Read on first use, because `next build` has no use for it.
 */
export function cssUrl(): string {
  css ??= `/static/app.css?v=${createHash('sha256').update(readFileSync(resolve(process.cwd(), 'public/app.css'))).digest('hex').slice(0, 10)}`;
  return css;
}
