// Master spec §3.9 — every game-balance tuning knob lives here, and only here
// (see CLAUDE.md non-negotiable #3). This is the one file src/engine/** is
// allowed to import from (docs/implementation_plan.md §5 engine purity).
import type { WindowN } from '../engine/types';

export const EPOCH = '2026-08-07'; // FROZEN 2026-08-06 (T25): day 1 is 2026-08-07.
export const P_EFFECT_PCT = 25;
export const EFFECT_D_RANGE: [number, number] = [0.18, 0.30];
export const NULL_SIG_BAND: [number, number] = [30, 180];
export const N_SCHEDULE: WindowN[] = [200, 250, 300, 350, 400];
export const MIN_CELL = 30;
export const DEBOUNCE_MS = 300;
export const MAX_ATTEMPTS = 20;
/** Prereg Mode's score rows, plus the cosmetic career counter. Hacking Mode is
 * scored by AUDIT_SCORING below. */
export const SCORING = {
  publishedCareer: 25, preregSigEffect: 150, preregNonsigNull: 100, preregNonsigEffect: 40, preregSigNull: 0,
} as const;
export const TIER_FORKS = { polite: 3, editorsPick: 10 } as const; // ≤3 → tier1, ≥10 → tier3
// GR6 RULING §1(h) (gr2-018), option (b) — egregiousness scales on DISTANCE
// FROM THE DEFAULT SPEC, not on the raw fork count. `TIER_FORKS` measured
// floundering as much as cheating: a greedy hill-climber publishes almost
// immediately, so the most efficient hacker got the quietest celebration, and
// a returning player's Act I got duller as they got better. Measured over 60
// consecutive real dates on this tree (see the W11 report): under TIER_FORKS
// the greedy model lands tier 1 on 55 of the 58 days it publishes (95%) and
// tier 3 on none; under TIER_MOVES below it lands 21 / 34 / 3 across the three
// tiers while the naive random walker lands 0 / 28 / 28 — spectacle now tracks
// what the player PUBLISHED rather than how long they took to find it.
//
// The count is over the four moves a methods section would have to confess:
// one-tailed, a subgroup restriction, an outlier exclusion, a transform.
// Outcome and covariates are deliberately NOT counted — see published.ts's
// `hackingMoves` for why. Like TIER_FORKS, TIER_MOVES is NOT in
// `dgpConstantVector()`: it cannot change a null day's curve (reveal.ts).
export const TIER_MOVES = { polite: 0, editorsPick: 3 } as const; // ≤0 moves → tier1, ≥3 → tier3
export const HETERO_MULTIPLIER = 1.6;
export const HETERO_PROB_PCT = 50;

// --- The Audit ---
/** Effect days on or after this date are no longer filtered on the adjusted
 * analysis finding the effect (see acceptEffectDay): that filter made one of
 * the five audit checks an answer key. Earlier dates keep the old rule, so no
 * past puzzle changes. Practice always uses the new rule. */
export const REBALANCE_FROM = '2027-01-01';
export const AUDIT_PICKS = 2;
/** Size of the fresh sample two of the checks recruit. */
export const AUDIT_FRESH_N = 200;
/** Label shuffles behind the `shuffle` check; (hits + 1) / (N + 1). */
export const AUDIT_SHUFFLES = 199;
/** Confidence slider, in percent. */
export const CONFIDENCE_STEP = 5;
/**
 * points = max - brierScale * (confidence - outcome)^2: a Brier rule, so
 * stating what you believe always maximises the expected score. 50% earns 0,
 * certain and right earns 100, certain and wrong costs 300. Never clamp it:
 * a floor would make bluffing pay.
 *
 * The decision rows keep an uninformed "report a null at once" (about 55 a day)
 * well below reading the data and judging it.
 */
export const AUDIT_SCORING = {
  max: 100, brierScale: 400, trueDiscovery: 80, soundNull: 40, falseDiscovery: 0, missedDiscovery: 0,
} as const;
