import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { productionHeaders } from './vite.config';

const read = (path: string) => readFileSync(new URL(`./${path}`, import.meta.url), 'utf8');

interface VercelConfig {
  headers: { headers: { key: string; value: string }[] }[];
}

const csp =
  (JSON.parse(read('vercel.json')) as VercelConfig).headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
const directive = (name: string) =>
  csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([key]) => key === name)
    ?.slice(1);
const scriptSrc = directive('script-src') ?? [];

// Bodies of every <script> without a src attribute, whatever its other attributes.
const inlineScripts = [...read('index.html').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attributes]) => !/\bsrc\s*=/i.test(attributes))
  .map(([, , body]) => body);

describe('Content-Security-Policy', () => {
  it('finds the inline scripts of index.html', () => {
    // index.html has the theme bootstrap today: zero matches means the matcher broke, not that all is fine.
    expect(inlineScripts.length).toBeGreaterThan(0);
  });

  it('allows each inline script of index.html by its hash', () => {
    for (const script of inlineScripts) {
      // Editing a script without updating its hash in vercel.json blocks it in production.
      const hash = createHash('sha256').update(script).digest('base64');
      expect(scriptSrc).toContain(`'sha256-${hash}'`);
    }
  });

  it('never allows unsafe-inline scripts', () => {
    expect(scriptSrc.length).toBeGreaterThan(0);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
  });

  it('only lets the page talk to its own origin', () => {
    // GitHub and the sites are reached by api/ on the server, never by the browser.
    expect(directive('default-src')).toEqual(["'self'"]);
    expect(directive('connect-src')).toEqual(["'self'"]);
    expect(directive('font-src')).toEqual(["'self'"]);
    expect(directive('img-src')).toEqual(["'self'"]);
  });

  it('blocks plugins, base rewrites, foreign forms and framing', () => {
    expect(directive('object-src')).toEqual(["'none'"]);
    expect(directive('base-uri')).toEqual(["'self'"]);
    expect(directive('form-action')).toEqual(["'self'"]);
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
  });

  it('is the CSP npm run preview serves', () => {
    // The build is checked in a browser under the production headers (vite.config.ts).
    expect(productionHeaders()['Content-Security-Policy']).toBe(csp);
    expect(productionHeaders()['X-Content-Type-Options']).toBe('nosniff');
  });
});

describe('headers rules', () => {
  const rules = (
    JSON.parse(read('vercel.json')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    }
  ).headers;
  const keys = (source: string) =>
    rules.find((rule) => rule.source === source)?.headers.map((header) => header.key);

  it('caches the hashed files of /assets/ for a year, and nothing else', () => {
    // Vite hashes every file name under /assets/; public/ files and index.html keep revalidating.
    const cached = rules.filter((rule) =>
      rule.headers.some((header) => header.key === 'Cache-Control'),
    );
    expect(cached).toEqual([
      {
        source: '/assets/(.*)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]);
  });

  it('keeps the security headers on every path, /assets/ included', () => {
    // Vercel applies every matching rule, so /assets/ gets both: the CSP must stay on "/(.*)".
    expect(keys('/(.*)')).toEqual([
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]);
  });
});

describe('SPA rewrite', () => {
  const rewrites = (
    JSON.parse(read('vercel.json')) as { rewrites: { source: string; destination: string }[] }
  ).rewrites;
  // The sources here are plain regex groups, so anchoring them reads them like Vercel does.
  const rewritten = (path: string) =>
    rewrites.some(
      (rule) => rule.destination === '/index.html' && new RegExp(`^${rule.source}$`).test(path),
    );

  it('sends SPA routes to index.html', () => {
    for (const path of ['/', '/fr', '/x/y']) {
      expect(rewritten(path)).toBe(true);
    }
  });

  it('leaves /api/ and /assets/ alone', () => {
    // An old hashed file asked for after a deploy must 404, not get index.html cached immutable for a year.
    for (const path of ['/api/status', '/api/owner', '/assets/index-old.js', '/assets/x.css']) {
      expect(rewritten(path)).toBe(false);
    }
  });
});

describe('status.eadroma.dev redirect', () => {
  const redirects = (
    JSON.parse(read('vercel.json')) as {
      redirects?: {
        source: string;
        has?: { type: string; value: string }[];
        destination: string;
        permanent?: boolean;
      }[];
    }
  ).redirects;

  it('sends every path of status.eadroma.dev to eadroma.dev with a 308', () => {
    // permanent: true is a 308, which keeps the method; the path is kept by :path*.
    expect(redirects).toEqual([
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'status.eadroma.dev' }],
        destination: 'https://eadroma.dev/:path*',
        permanent: true,
      },
    ]);
  });
});
