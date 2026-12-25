import { describe, expect, it } from 'vitest';
import fixture from '@/fixtures/status.json';
import incident from '@/fixtures/status-incident.json';
import { repos } from '@/config/repos';
import { sites } from '@/config/sites';
import { CI_STATES, SITE_STATES, type StatusResponse } from './status';

const isIsoDate = (value: unknown) =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) && value.includes('T');

// JSON imports widen literals to string: check the fixture against the contract at run time.
function contractErrors(data: unknown): string[] {
  const errors: string[] = [];
  const body = data as Partial<Record<keyof StatusResponse, unknown>>;
  if (!isIsoDate(body.checkedAt)) errors.push('checkedAt');
  if (body.stale !== undefined && typeof body.stale !== 'boolean') errors.push('stale');
  if (!Array.isArray(body.sites) || !Array.isArray(body.repos)) return [...errors, 'arrays'];
  for (const s of body.sites as Record<string, unknown>[]) {
    if (typeof s.id !== 'string') errors.push('site.id');
    if (!(SITE_STATES as readonly unknown[]).includes(s.state))
      errors.push(`${String(s.id)}.state`);
    for (const key of ['httpStatus', 'ms'])
      if (s[key] !== undefined && !Number.isInteger(s[key])) errors.push(`${String(s.id)}.${key}`);
    if (s.state === 'soon' && (s.httpStatus !== undefined || s.ms !== undefined))
      errors.push(`${String(s.id)}: soon is never requested`);
  }
  for (const r of body.repos as Record<string, unknown>[]) {
    const name = String(r.fullName);
    if (typeof r.fullName !== 'string') errors.push('repo.fullName');
    if (!(CI_STATES as readonly unknown[]).includes(r.ci)) errors.push(`${name}.ci`);
    if (!Number.isInteger(r.openPrs) || (r.openPrs as number) < 0) errors.push(`${name}.openPrs`);
    if (!isIsoDate(r.lastCommitAt)) errors.push(`${name}.lastCommitAt`);
    const language = r.language as { name?: unknown; color?: unknown } | null;
    if (
      language !== null &&
      (typeof language.name !== 'string' ||
        (language.color !== null && typeof language.color !== 'string'))
    )
      errors.push(`${name}.language`);
    if (r.siteId !== undefined && typeof r.siteId !== 'string') errors.push(`${name}.siteId`);
  }
  return errors;
}

// The incident fixture shows slow, down and unanswered sites for the home page tests and
// screenshots. Only the portfolio is live in the config, so it cannot match the config like
// status.json does: it only has to follow the contract.
describe('src/fixtures/status-incident.json', () => {
  it('follows the contract of src/types/status.ts', () => {
    expect(contractErrors(incident)).toEqual([]);
  });

  it('has a slow site, a down site and a failed CI run', () => {
    expect(incident.sites.map((s) => s.state)).toEqual(expect.arrayContaining(['slow', 'down']));
    expect(incident.repos.map((r) => r.ci)).toContain('failure');
  });
});

describe('src/fixtures/status.json', () => {
  it('follows the contract of src/types/status.ts', () => {
    expect(contractErrors(fixture)).toEqual([]);
  });

  it('has one entry per configured site and repository, in config order', () => {
    expect(fixture.sites.map((s) => s.id)).toEqual(sites.map((s) => s.id));
    expect(fixture.repos.map((r) => r.fullName)).toEqual(repos.map((r) => `${r.owner}/${r.name}`));
  });

  it('marks exactly the config soon sites as soon', () => {
    const soon = sites.filter((s) => s.state === 'soon').map((s) => s.id);
    expect(fixture.sites.filter((s) => s.state === 'soon').map((s) => s.id)).toEqual(soon);
  });

  it('links repositories to the sites the config links them to', () => {
    expect(fixture.repos.map((r) => ('siteId' in r ? r.siteId : undefined))).toEqual(
      repos.map((r) => r.siteId),
    );
  });

  it('catches a broken payload', () => {
    expect(
      contractErrors({
        checkedAt: 'yesterday',
        sites: [{ id: 'x', state: 'online' }],
        repos: [{ fullName: 'a/b', ci: 'green', openPrs: -1, lastCommitAt: '', language: {} }],
      }),
    ).toEqual([
      'checkedAt',
      'x.state',
      'a/b.ci',
      'a/b.openPrs',
      'a/b.lastCommitAt',
      'a/b.language',
    ]);
  });
});
