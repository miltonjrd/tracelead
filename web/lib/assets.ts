import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let css: string | undefined;

/**
 * The stylesheet is the one Fastify serves, so both parts look alike. The hash is `assetUrl`'s: the
 * first ten hex digits of the file's sha256. Read on first use, because `next build` has no use for it.
 * The standalone server changes into its own `web/` folder, so there the file is one level up.
 */
export function cssUrl(): string {
  if (!css) {
    const file = ['public/app.css', '../public/app.css'].map((path) => resolve(/*turbopackIgnore: true*/ process.cwd(), path)).find(existsSync);
    css = `/static/app.css?v=${createHash('sha256').update(readFileSync(file!)).digest('hex').slice(0, 10)}`;
  }
  return css;
}
