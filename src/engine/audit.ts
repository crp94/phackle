// The Audit: five honest checks a player can run on their own finding before
// the truth. Pure functions of the held day and what the player did.
//
// SPOILER RULE: a result carries estimates and p-values only. The day's effect
// is used to draw the fresh sample, never returned.
//
// When a null was reported there is no finding to check, so the per-outcome
// checks report all four outcomes: the question becomes "was anything there?".
import { AUDIT_FRESH_N, AUDIT_SHUFFLES } from '../game/tuning';
import { runSpecCore } from './analyze';
import { canonicalSpecFor } from './day';
import type { GeneratedDay } from './day';
import type { Dataset } from './dgp';
import { generateDataset } from './dgp';
import { fnv1a32, mulberry32 } from './prng';
import { AXES, enumerateCurve } from './specGrid';
import type { AuditCheck, AuditFit, AuditResult, Outcome, Spec, WindowN } from './types';

function fitOf(data: Dataset, spec: Spec, n: WindowN): AuditFit {
  const r = runSpecCore(data, spec, n);
  return { outcome: spec.outcome, n: r.n, beta: r.beta, ci: r.ci, p: r.p, log: spec.transform === 'log1p' };
}

/** New participants from the same process: a seed no puzzle attempt uses, and
 * a different one per check, so two follow-ups are two independent studies. */
export function freshSample(day: GeneratedDay, check: 'replicate' | 'fresh'): Dataset {
  return generateDataset(fnv1a32(`audit:${check}:${day.source.key}`), day.source.effect);
}

function siblingRows(data: Dataset, outcomes: readonly Outcome[], n: WindowN) {
  const rows = outcomes.map((outcome) => ({ outcome, up: 0, down: 0, total: 0 }));
  for (const point of enumerateCurve(data, n)) {
    // Two-tailed only: a one-tailed twin is the same fit counted twice.
    const row = point.spec.tails === 'two' ? rows.find((r) => r.outcome === point.spec.outcome) : undefined;
    if (!row || !point.valid) continue;
    row.total++;
    if (point.p >= 0.05) continue;
    if (runSpecCore(data, point.spec, n).beta > 0) row.up++;
    else row.down++;
  }
  return rows;
}

/**
 * Permutation answer to "how often would a search like yours find something
 * this good by luck?": shuffle who got the treatment, rerun every analysis the
 * player tried, keep the best p, and compare it with theirs (the min-p
 * adjustment of Westfall & Young). It does not count peeking at growing data.
 */
function shuffleTest(day: GeneratedDay, n: WindowN, target: Spec | null, explored: Spec[]) {
  const best = (data: Dataset) => explored.reduce((lo, s) => Math.min(lo, runSpecCore(data, s, n).p), 1);
  const bestP = target ? runSpecCore(day.data, target, n).p : best(day.data);
  const rng = mulberry32(fnv1a32(`shuffle:${day.source.key}`));
  let asGood = 0;
  for (let b = 0; b < AUDIT_SHUFFLES; b++) {
    const x = day.data.x.slice();
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const held = x[i];
      x[i] = x[j];
      x[j] = held;
    }
    // Stops at the first analysis that is as good: the rest cannot change it.
    const shuffled = { ...day.data, x };
    if (explored.some((s) => runSpecCore(shuffled, s, n).p <= bestP)) asGood++;
  }
  return { tried: explored.length, bestP, adjustedP: (asGood + 1) / (AUDIT_SHUFFLES + 1) };
}

export function runAudit(
  day: GeneratedDay,
  n: WindowN,
  check: AuditCheck,
  published: Spec | null,
  last: Spec,
  explored: Spec[],
): AuditResult {
  const outcomes: readonly Outcome[] = published ? [published.outcome] : AXES.outcome;
  switch (check) {
    case 'replicate': {
      const data = freshSample(day, check);
      const spec = published ?? last;
      return { check, fits: outcomes.map((outcome) => fitOf(data, { ...spec, outcome }, AUDIT_FRESH_N)) };
    }
    case 'adjust':
      return { check, fits: outcomes.map((o) => fitOf(day.data, canonicalSpecFor(o), n)) };
    case 'fresh': {
      const data = freshSample(day, check);
      return { check, fits: outcomes.map((o) => fitOf(data, canonicalSpecFor(o), AUDIT_FRESH_N)) };
    }
    case 'siblings':
      return { check, rows: siblingRows(day.data, outcomes, n) };
    case 'shuffle':
      return { check, ...shuffleTest(day, n, published, explored) };
  }
}
