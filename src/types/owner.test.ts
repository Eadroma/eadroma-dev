import { describe, expect, it } from 'vitest';
import { CI_STATES } from './status';
import { MAX_PACKAGES, OWNER_ERRORS, SEVERITIES, type OwnerResponse } from './owner';

const isIsoDate = (value: unknown) =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) && value.includes('T');
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

// The shape api/owner.ts sends and OwnerPanel reads, checked at run time.
function contractErrors(data: unknown): string[] {
  const errors: string[] = [];
  const body = data as Partial<Record<keyof OwnerResponse, unknown>>;
  if (!isIsoDate(body.checkedAt)) errors.push('checkedAt');
  for (const key of ['alertsError', 'reposError'] as const)
    if (body[key] !== undefined && !(OWNER_ERRORS as readonly unknown[]).includes(body[key]))
      errors.push(key);
  if (!Array.isArray(body.alerts) || !Array.isArray(body.repos)) return [...errors, 'arrays'];
  for (const a of body.alerts as Record<string, unknown>[]) {
    const name = String(a.fullName);
    if (typeof a.fullName !== 'string' || !a.fullName.includes('/')) errors.push('alert.fullName');
    if (!isCount(a.total) || a.total === 0) errors.push(`${name}.total`);
    if (a.more !== undefined && typeof a.more !== 'boolean') errors.push(`${name}.more`);
    const by = a.bySeverity as Record<string, unknown> | undefined;
    if (!by || !SEVERITIES.every((s) => isCount(by[s]))) errors.push(`${name}.bySeverity`);
    const packages = a.packages as unknown[];
    if (
      !Array.isArray(packages) ||
      packages.length > MAX_PACKAGES ||
      !packages.every((p) => typeof p === 'string')
    )
      errors.push(`${name}.packages`);
  }
  for (const r of body.repos as Record<string, unknown>[]) {
    const name = String(r.fullName);
    if (typeof r.fullName !== 'string') errors.push('repo.fullName');
    if (!(CI_STATES as readonly unknown[]).includes(r.ci)) errors.push(`${name}.ci`);
    if (!isCount(r.openPrs)) errors.push(`${name}.openPrs`);
    if (!isIsoDate(r.lastCommitAt)) errors.push(`${name}.lastCommitAt`);
    if (typeof r.isPrivate !== 'boolean') errors.push(`${name}.isPrivate`);
  }
  return errors;
}

const sample: OwnerResponse = {
  checkedAt: '2026-12-24T15:36:00.000Z',
  alerts: [
    {
      fullName: 'example/public-repo',
      total: 2,
      bySeverity: { critical: 0, high: 1, medium: 1, low: 0 },
      packages: ['undici', 'vite'],
    },
  ],
  alertsError: 'forbidden',
  repos: [
    {
      fullName: 'example/private-repo',
      ci: 'success',
      openPrs: 3,
      lastCommitAt: '2026-12-24T14:36:00.000Z',
      language: null,
      isPrivate: true,
    },
  ],
};

describe('src/types/owner.ts', () => {
  it('orders severities from the most serious', () => {
    expect(SEVERITIES).toEqual(['critical', 'high', 'medium', 'low']);
  });

  it('accepts a full answer', () => {
    expect(contractErrors(sample)).toEqual([]);
  });

  it('catches a broken payload', () => {
    expect(
      contractErrors({
        checkedAt: 'now',
        alertsError: 'Bad credentials',
        alerts: [{ fullName: 'a/b', total: 0, bySeverity: { high: 1 }, packages: 'vite' }],
        repos: [{ fullName: 'c/d', ci: 'green', openPrs: -1, lastCommitAt: '' }],
      }),
    ).toEqual([
      'checkedAt',
      'alertsError',
      'a/b.total',
      'a/b.bySeverity',
      'a/b.packages',
      'c/d.ci',
      'c/d.openPrs',
      'c/d.lastCommitAt',
      'c/d.isPrivate',
    ]);
  });
});
