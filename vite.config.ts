/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Never inline fonts as data: URLs: the CSP has font-src 'self', so a small subset would be
 * blocked. Other assets keep Vite's default (undefined).
 */
export const assetsInlineLimit = (filePath: string) =>
  /\.woff2?$/i.test(filePath) ? false : undefined;

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

/**
 * The headers vercel.json sends on every path, so `npm run preview` runs the build under the
 * production CSP. Not in `npm run dev`: Vite's dev client injects inline scripts.
 */
export function productionHeaders(): Record<string, string> {
  const config = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, 'vercel.json'), 'utf8'),
  ) as VercelConfig;
  const all = config.headers.find((rule) => rule.source === '/(.*)')?.headers ?? [];
  return Object.fromEntries(all.map(({ key, value }) => [key, value]));
}

// https://vite.dev/config/
export default defineConfig({
  build: { assetsInlineLimit },
  preview: { headers: productionHeaders() },
  plugins: [react(), tailwindcss()],
  test: {
    // Node 25+ has its own localStorage, undefined without --localstorage-file, and it hides
    // happy-dom's. Node 22 accepts the flag too, so the tests run the same on both.
    execArgv: ['--no-experimental-webstorage'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
