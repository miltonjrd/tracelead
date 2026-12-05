import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// The app imports from `../src`, so the repository is the root, not this package with its own lockfile.
const root = resolve(import.meta.dirname, '..');

// `standalone` is what the production image runs: a server with only the files it was traced to need.
const config: NextConfig = { output: 'standalone', outputFileTracingRoot: root, turbopack: { root } };

export default config;
