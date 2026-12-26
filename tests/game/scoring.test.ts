// Master spec §2.8 — daily scoring. Pure logic, no DOM — plain node env
// (vite.config.ts default; no jsdom pragma needed).
import { describe, expect, it } from 'vitest';
import {
  auditPoints,
  callFromConfidence,
  callIsCorrect,
  claimIsTrue,
  scoreDay,
  type ScoreDayInput,
} from '../../src/game/scoring';
import { AUDIT_SCORING, SCORING } from '../../src/game/tuning';

describe('auditPoints', () => {
  it('50% earns 0 whether or not the claim is true', () => {
    expect(auditPoints(0.5, true)).toBe(0);
    expect(auditPoints(0.5, false)).toBe(0);
  });

  it('certain and right earns 100', () => {
    expect(auditPoints(1, true)).toBe(100);
    expect(auditPoints(0, false)).toBe(100);
  });

  it('certain and wrong costs 300, unclamped', () => {
    expect(auditPoints(1, false)).toBe(-300);
    expect(auditPoints(0, true)).toBe(-300);
  });

  it('reporting your own belief maximises the expected score', () => {
    const grid = Array.from({ length: 21 }, (_, i) => i / 20);
    for (const p of grid) {
      const expected = (q: number) => p * auditPoints(q, true) + (1 - p) * auditPoints(q, false);
      for (const q of grid) {
        if (q !== p) expect(expected(q), `belief ${p}, report ${q}`).toBeLessThan(expected(p));
      }
    }
  });
});

describe('claimIsTrue', () => {
  it('after publishing, only a REPLICATED finding is true', () => {
    expect(claimIsTrue(true, 'REPLICATED', 'effect')).toBe(true);
    expect(claimIsTrue(true, 'RETRACTED', 'effect')).toBe(false);
    expect(claimIsTrue(true, 'RETRACTED', 'null')).toBe(false);
  });

  it('after reporting a null, it is whether there was an effect', () => {
    expect(claimIsTrue(false, 'MISSED_DISCOVERY', 'effect')).toBe(true);
    expect(claimIsTrue(false, 'CONFIRMED_NULL', 'null')).toBe(false);
  });
});

describe('callFromConfidence / callIsCorrect', () => {
  it('takes the side of 50% the number falls on, and none at exactly 0.5', () => {
    expect(callFromConfidence(0)).toBe('noise');
    expect(callFromConfidence(0.45)).toBe('noise');
    expect(callFromConfidence(0.5)).toBeNull();
    expect(callFromConfidence(0.55)).toBe('real');
    expect(callFromConfidence(1)).toBe('real');
  });

  it('real matches a true claim, noise a false one', () => {
    expect(callIsCorrect('real', true)).toBe(true);
    expect(callIsCorrect('real', false)).toBe(false);
    expect(callIsCorrect('noise', false)).toBe(true);
    expect(callIsCorrect('noise', true)).toBe(false);
  });
});

function hack(overrides: Partial<ScoreDayInput> = {}): ScoreDayInput {
  return { mode: 'hack', dayType: 'null', published: true, confidence: 0.5, stamp: 'RETRACTED', ...overrides };
}

describe('scoreDay — Hacking Mode decision and audit rows', () => {
  it.each([
    ['true discovery', true, 'effect', 'REPLICATED', 'summary.breakdownTrueDiscovery', AUDIT_SCORING.trueDiscovery],
    ['false positive', true, 'null', 'RETRACTED', 'summary.breakdownFalsePositive', AUDIT_SCORING.falseDiscovery],
    ['retracted on an effect day', true, 'effect', 'RETRACTED', 'summary.breakdownFalsePositive', AUDIT_SCORING.falseDiscovery],
    ['missed discovery', false, 'effect', 'MISSED_DISCOVERY', 'summary.breakdownMissedDiscovery', AUDIT_SCORING.missedDiscovery],
    ['confirmed null', false, 'null', 'CONFIRMED_NULL', 'summary.breakdownConfirmedNull', AUDIT_SCORING.soundNull],
  ] as const)('%s', (_name, published, dayType, stamp, key, points) => {
    const r = scoreDay(hack({ published, dayType, stamp, confidence: 0.5 }));
    expect(r.breakdown).toEqual([
      [key, points],
      ['summary.breakdownAudit', 0],
    ]);
    expect(r.score).toBe(points);
  });

  it('adds the audit points to the decision row', () => {
    const r = scoreDay(hack({ dayType: 'effect', stamp: 'REPLICATED', confidence: 0.8 }));
    expect(r.breakdown).toEqual([
      ['summary.breakdownTrueDiscovery', AUDIT_SCORING.trueDiscovery],
      ['summary.breakdownAudit', auditPoints(0.8, true)],
    ]);
    expect(r.score).toBe(AUDIT_SCORING.trueDiscovery + auditPoints(0.8, true));
  });

  it('lets the day total go negative on a confident wrong call', () => {
    expect(scoreDay(hack({ confidence: 1 })).score).toBe(-300);
  });

  it('pays career points for publishing, true or not', () => {
    expect(scoreDay(hack({ stamp: 'REPLICATED', dayType: 'effect' })).career).toBe(SCORING.publishedCareer);
    expect(scoreDay(hack()).career).toBe(SCORING.publishedCareer);
    expect(scoreDay(hack({ published: false, stamp: 'CONFIRMED_NULL' })).career).toBe(0);
  });
});

function prereg(overrides: Partial<ScoreDayInput>): ScoreDayInput {
  return { mode: 'prereg', dayType: 'null', published: true, confidence: null, stamp: 'RETRACTED', ...overrides };
}

describe('scoreDay — Prereg Mode rows', () => {
  it.each([
    ['significant and replicated', 'effect', 'REPLICATED', true, 'summary.breakdownTrueDiscovery', SCORING.preregSigEffect],
    ['non-significant on a null day', 'null', 'CONFIRMED_NULL', false, 'summary.breakdownConfirmedNull', SCORING.preregNonsigNull],
    ['non-significant on an effect day', 'effect', 'MISSED_DISCOVERY', false, 'summary.breakdownUnderpoweredLuck', SCORING.preregNonsigEffect],
    ['significant on a null day', 'null', 'RETRACTED', true, 'summary.breakdownFalsePositive', SCORING.preregSigNull],
    ['significant on the wrong outcome of an effect day', 'effect', 'RETRACTED', true, 'summary.breakdownFalsePositive', SCORING.preregSigNull],
  ] as const)('%s', (_name, dayType, stamp, preregSig, key, points) => {
    const r = scoreDay(prereg({ dayType, stamp, preregSig }));
    expect(r.breakdown).toEqual([[key, points]]);
    expect(r.score).toBe(points);
    expect(r.career).toBe(0);
  });

  it('ignores a confidence, if one is ever passed', () => {
    const r = scoreDay(prereg({ stamp: 'CONFIRMED_NULL', preregSig: false, confidence: 1 }));
    expect(r.score).toBe(SCORING.preregNonsigNull);
    expect(r.breakdown).toHaveLength(1);
  });
});
