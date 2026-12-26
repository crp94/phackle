// The five audit checks, against real generated days.
import { describe, expect, it } from 'vitest';
import { freshSample, runAudit } from '../../src/engine/audit';
import { runSpecCore } from '../../src/engine/analyze';
import { canonicalSpecFor, generateDay, generatePractice, type GeneratedDay } from '../../src/engine/day';
import { enumerateCurve, sigCount } from '../../src/engine/specGrid';
import { dayTypeFor } from '../../src/engine/seeds';
import type { AuditCheck, Spec } from '../../src/engine/types';
import { AUDIT_FRESH_N, AUDIT_SHUFFLES, NULL_SIG_BAND, REBALANCE_FROM } from '../../src/game/tuning';
import { DEFAULT_SPEC } from '../../src/game/store';
import { nextIsoDate } from './helpers/dates';

function findDay(type: 'null' | 'effect', from: string): GeneratedDay {
  let iso = from;
  while (dayTypeFor(iso) !== type) iso = nextIsoDate(iso);
  return generateDay(iso, 20);
}
const NULL_DAY = findDay('null', '2026-09-01');
const EFFECT_DAY = findDay('effect', '2026-09-01');
const CHECKS: AuditCheck[] = ['replicate', 'adjust', 'fresh', 'siblings', 'shuffle'];
const spec: Spec = { ...DEFAULT_SPEC, outcome: 2, subgroup: 'age_lt40' };
const run = (day: GeneratedDay, check: AuditCheck, published: Spec | null = spec, explored = [DEFAULT_SPEC, spec]) =>
  runAudit(day, 200, check, published, spec, explored);

describe('runAudit', () => {
  it('gives the same answer every time, for everyone', () => {
    for (const check of CHECKS) expect(run(NULL_DAY, check)).toEqual(run(NULL_DAY, check));
  });

  it('never carries the truth in a result', () => {
    for (const check of CHECKS) {
      expect(JSON.stringify(run(EFFECT_DAY, check))).not.toMatch(/dayType|trueOutcome|trueBeta|hetero|effect|stamp/i);
    }
  });

  it('replicates the published analysis on new people', () => {
    const r = run(NULL_DAY, 'replicate');
    if (r.check !== 'replicate') throw new Error('wrong check');
    const want = runSpecCore(freshSample(NULL_DAY, 'replicate'), spec, AUDIT_FRESH_N);
    expect(r.fits).toEqual([{ outcome: 2, n: want.n, beta: want.beta, ci: want.ci, p: want.p, log: false }]);
    expect(want.beta).not.toBe(runSpecCore(NULL_DAY.data, spec, 200).beta);
  });

  it('adjusts on the same data, everyone included', () => {
    const r = run(NULL_DAY, 'adjust');
    if (r.check !== 'adjust') throw new Error('wrong check');
    expect(r.fits[0].p).toBe(runSpecCore(NULL_DAY.data, canonicalSpecFor(2), 200).p);
  });

  it('counts every two-tailed sibling once, by direction', () => {
    const r = run(NULL_DAY, 'siblings');
    if (r.check !== 'siblings') throw new Error('wrong check');
    const curve = enumerateCurve(NULL_DAY.data, 200).filter((c) => c.valid && c.spec.outcome === 2 && c.spec.tails === 'two');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].total).toBe(curve.length);
    expect(r.rows[0].up + r.rows[0].down).toBe(curve.filter((c) => c.p < 0.05).length);
  });

  it('covers all four outcomes when a null was reported', () => {
    for (const check of ['replicate', 'adjust', 'fresh', 'siblings'] as const) {
      const r = run(NULL_DAY, check, null);
      const rows = r.check === 'siblings' ? r.rows : r.check === 'shuffle' ? [] : r.fits;
      expect(rows.map((x) => x.outcome)).toEqual([0, 1, 2, 3]);
    }
  });

  it('penalises a longer search in the shuffle test', () => {
    const adjusted = (explored: Spec[]) => {
      const r = run(NULL_DAY, 'shuffle', spec, explored);
      if (r.check !== 'shuffle') throw new Error('wrong check');
      expect(r.tried).toBe(explored.length);
      expect(r.adjustedP).toBeGreaterThanOrEqual(1 / (AUDIT_SHUFFLES + 1));
      expect(r.adjustedP).toBeLessThanOrEqual(1);
      return r.adjustedP;
    };
    const wide = ([0, 1, 2, 3] as const).flatMap((outcome) =>
      (['all', 'age_lt40', 'age_ge40', 'urban'] as const).map((subgroup) => ({ ...spec, outcome, subgroup }))
    );
    expect(adjusted(wide)).toBeGreaterThan(adjusted([spec]));
  });

  it('draws the fresh sample from the same kind of day', () => {
    const outcome = EFFECT_DAY.puzzle.trueOutcome!;
    const beta = runSpecCore(freshSample(EFFECT_DAY, 'fresh'), canonicalSpecFor(outcome), 400).beta;
    expect(beta).toBeGreaterThan(0);
  });

  it('recruits different people for each of the two follow-up checks', () => {
    expect(freshSample(NULL_DAY, 'replicate').y[0]).not.toEqual(freshSample(NULL_DAY, 'fresh').y[0]);
  });
});

describe('the 2027 rule for effect days', () => {
  const firstNew = findDay('effect', REBALANCE_FROM);

  it('only asks that the day be hackable, from the default analysis up', () => {
    expect(sigCount(enumerateCurve(firstNew.data, 200))).toBeGreaterThanOrEqual(NULL_SIG_BAND[0]);
    expect(runSpecCore(firstNew.data, DEFAULT_SPEC, 200).p).toBeGreaterThanOrEqual(0.05);
  });

  it('leaves earlier days on the old rule', () => {
    const canonical = canonicalSpecFor(EFFECT_DAY.puzzle.trueOutcome!);
    expect(runSpecCore(EFFECT_DAY.data, canonical, 400).p).toBeLessThan(0.05);
  });

  it('no longer guarantees that the adjusted analysis finds the effect', () => {
    let missed = false;
    for (let seed = 1; seed <= 200 && !missed; seed++) {
      const { puzzle, data } = generatePractice(seed, 20);
      missed = puzzle.dayType === 'effect' && runSpecCore(data, canonicalSpecFor(puzzle.trueOutcome!), 400).p >= 0.05;
    }
    expect(missed).toBe(true);
  });
});
