// Master spec §2.8 — daily scoring. Pure functions of the day's outcome; no
// wall clock, no storage access (that lives in storage.ts, which persists the
// numbers this module computes).
import type { CopyKey } from '../content/en/copy';
import type { DayType } from '../engine/types';
import type { RevealPayload } from '../engine/protocol';
import { AUDIT_SCORING, SCORING } from './tuning';

/**
 * What the player's confidence is about. After publishing: "my finding is
 * real", so a retracted paper is never a correct call. After reporting a null:
 * "there was something here to find".
 */
export function claimIsTrue(published: boolean, stamp: RevealPayload['stamp'], dayType: DayType): boolean {
  return published ? stamp === 'REPLICATED' : dayType === 'effect';
}

/** The side of 50% a stated probability falls on; exactly 50% takes no side. */
export function callFromConfidence(confidence: number): 'real' | 'noise' | null {
  if (confidence === 0.5) return null;
  return confidence > 0.5 ? 'real' : 'noise';
}

export function callIsCorrect(call: 'real' | 'noise', claimTrue: boolean): boolean {
  return (call === 'real') === claimTrue;
}

/** Brier-rule points for stating `confidence` (0..1). See AUDIT_SCORING. */
export function auditPoints(confidence: number, claimTrue: boolean): number {
  const miss = confidence - (claimTrue ? 1 : 0);
  return Math.round(AUDIT_SCORING.max - AUDIT_SCORING.brierScale * miss * miss);
}

export interface ScoreDayInput {
  mode: 'hack' | 'prereg';
  dayType: DayType;
  published: boolean;
  /** null in Prereg Mode, which has no Audit. */
  confidence: number | null;
  stamp: RevealPayload['stamp'];
  /** Prereg Mode only: was the single committed analysis significant? */
  preregSig?: boolean;
}

export interface ScoreDayResult {
  score: number;
  /** Cosmetic counter: publishing pays career points whether or not it is
   * true. Never part of `score`. */
  career: number;
  breakdown: [CopyKey, number][];
}

export function scoreDay(i: ScoreDayInput): ScoreDayResult {
  return i.mode === 'prereg' ? scorePrereg(i) : scoreHack(i);
}

function scoreHack(i: ScoreDayInput): ScoreDayResult {
  const claimTrue = claimIsTrue(i.published, i.stamp, i.dayType);
  const decision: [CopyKey, number] = i.published
    ? claimTrue
      ? ['summary.breakdownTrueDiscovery', AUDIT_SCORING.trueDiscovery]
      : ['summary.breakdownFalsePositive', AUDIT_SCORING.falseDiscovery]
    : claimTrue
      ? ['summary.breakdownMissedDiscovery', AUDIT_SCORING.missedDiscovery]
      : ['summary.breakdownConfirmedNull', AUDIT_SCORING.soundNull];
  const audit = i.confidence === null ? 0 : auditPoints(i.confidence, claimTrue);
  return {
    score: decision[1] + audit,
    career: i.published ? SCORING.publishedCareer : 0,
    breakdown: [decision, ['summary.breakdownAudit', audit]],
  };
}

function scorePrereg(i: ScoreDayInput): ScoreDayResult {
  const sig = i.preregSig === true;
  let key: CopyKey;
  let score: number;

  // The stamp, not the day type: significant on the wrong outcome of an
  // effect day is a false positive like any other.
  if (sig && i.stamp === 'REPLICATED') {
    key = 'summary.breakdownTrueDiscovery';
    score = SCORING.preregSigEffect;
  } else if (!sig && i.dayType === 'null') {
    key = 'summary.breakdownConfirmedNull';
    score = SCORING.preregNonsigNull;
  } else if (!sig && i.dayType === 'effect') {
    key = 'summary.breakdownUnderpoweredLuck';
    score = SCORING.preregNonsigEffect;
  } else {
    // sig && dayType === 'null': the false positive a preregistered analysis
    // still gets. §2.8 calls it "the real 5% false positive"; the ROW is
    // unchanged (it is the spec's, and it scores 0 either way), but the rate is
    // not 5% in this DGP and the reveal no longer says it is — measured 19.6%
    // for the form's default spec at N=400 over 591 accepted null days, because
    // X is assigned from the same latents the outcomes load on. See
    // `reveal.preregFalsePositive`'s note in src/content/en/copy.ts (gr6-009,
    // ruling §1(a)) for the full table and the guard in
    // tests/engine/day.test.ts.
    key = 'summary.breakdownFalsePositive';
    score = SCORING.preregSigNull;
  }

  // Prereg Mode has no career-points row (§2.8 lists it only among the
  // Hacking Mode rows) and never consults forks/callCorrect — its four rows
  // are fully determined by preregSig + dayType alone.
  return { score, career: 0, breakdown: [[key, score]] };
}
