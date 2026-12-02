import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// The app imports from `../src`, so the repository is the root, not this package with its own lockfile.
const root = resolve(import.meta.dirname, '..');

const config: NextConfig = { turbopack: { root } };

export default config;
