/*
 * Build a browser-ready Supabase SDK file for GitHub Pages.
 * This runs in GitHub Actions so the live site serves the SDK locally.
 */
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [path.join(root, 'supabase-sdk-entry.js')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'inline',
  outfile: path.join(root, 'supabase-sdk.js'),
});

console.log('Built local Supabase browser SDK at ./supabase-sdk.js');
