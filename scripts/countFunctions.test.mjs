import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');
const script = path.join(root, 'scripts/countFunctions.mjs');
const run = (cwd) => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
const listed = (stdout) => stdout.split('\n').flatMap((line) => line.match(/^ {2}(.+)/)?.[1] ?? []);

const temporary = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A git repo with these empty files staged (git ls-files reads the index) and the real ignore rule. */
function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'count-functions-'));
  temporary.push(dir);
  for (const file of files) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), '');
  }
  writeFileSync(path.join(dir, '.vercelignore'), 'api/**/*.test.ts\n');
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '-f', '.'], { cwd: dir });
  return dir;
}
const routes = (count) => Array.from({ length: count }, (_, i) => `api/route${i}.ts`);

describe('countFunctions', () => {
  it('counts the 7 functions of this repo', () => {
    // Update this list when you add or remove a route.
    const { status, stdout } = run(root);
    expect(listed(stdout)).toEqual([
      'api/auth/callback.ts',
      'api/auth/login.ts',
      'api/auth/logout.ts',
      'api/history.ts',
      'api/me.ts',
      'api/owner.ts',
      'api/status.ts',
    ]);
    expect(stdout).toContain('Vercel functions: 7 of 12');
    expect(status).toBe(0);
  });

  it('passes at 12 and still prints the count', () => {
    const { status, stdout, stderr } = run(repo(routes(12)));
    expect(stdout).toContain('Vercel functions: 12 of 12');
    expect(stderr).toBe('');
    expect(status).toBe(0);
  });

  it('fails at 13, with the count and the list', () => {
    const { status, stdout, stderr } = run(repo(routes(13)));
    expect(status).toBe(1);
    expect(stderr).toContain('Too many Vercel functions: 13, the Hobby limit is 12.');
    expect(listed(stdout)).toEqual(routes(13).sort());
  });

  it('skips what Vercel skips, and counts a helper left in api/', () => {
    const counted = ['api/[id].ts', 'api/a/b/deep.tsx', 'api/helper.ts', 'api/old.js', 'api/x.py'];
    const skipped = [
      'api/_lib/session.ts',
      'api/a/_private.ts',
      'api/a/.hidden.ts',
      'api/a/route.test.ts',
      'api/data.json',
      'api/main_test.go',
      'api/node_modules/pkg/index.js',
      'api/route.test.ts',
      'api/types.d.ts',
      'src/api/other.ts',
    ];
    expect(listed(run(repo([...counted, ...skipped])).stdout)).toEqual(counted);
  });
});
