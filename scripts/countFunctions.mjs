// Fails when api/ holds more functions than a Vercel Hobby deployment accepts. Run from the repo root.
import { execFileSync } from 'node:child_process';

const MAX_FUNCTIONS = 12;

const lsFiles = (...args) =>
  execFileSync('git', ['ls-files', '-z', ...args, '--', 'api'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);

/**
 * Same rule as Vercel's maybeGetApiBuilder and getApiMatches (packages/fs-detectors/src/detect-builders.ts):
 * one function per source file, except under a name starting with `_` or `.`. A file without a
 * handler still counts: Vercel only skips it when VERCEL_NODE_FILTER_ENTRYPOINTS=1.
 */
const isFunction = (file) =>
  /\.(js|mjs|ts|tsx|go|py|rb|rs)$/.test(file) &&
  !/\/[_.]|\/node_modules\/|\.d\.ts$|_test\.go$/.test(file);

// .vercelignore has the .gitignore syntax, so git itself applies it.
const ignored = new Set(lsFiles('--cached', '--ignored', '--exclude-from=.vercelignore'));
const functions = lsFiles('--cached').filter((file) => isFunction(file) && !ignored.has(file));

console.log(`Vercel functions: ${functions.length} of ${MAX_FUNCTIONS} allowed on Hobby`);
for (const file of functions) console.log(`  ${file}`);

if (functions.length > MAX_FUNCTIONS) {
  console.error(
    `Too many Vercel functions: ${functions.length}, the Hobby limit is ${MAX_FUNCTIONS}. ` +
      'Group routes in one file, or move shared code to api/_lib/.',
  );
  process.exitCode = 1;
}
