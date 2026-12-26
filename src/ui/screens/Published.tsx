// The PUBLISHED screen (master spec §2.5/§7.3; DESIGN.md throughout) --
// Act I's sincere payoff: full-bleed fake-journal celebration, played 100%
// straight. Reads ONLY the store + useLocale content, behind the app-level
// loading gate (see src/ui/App.tsx) -- no props are required in real use.
//
// Standalone screen (no router of its own): the store hook is injected via
// `useStore` (defaulting to the app's real singleton, src/game/store.ts's
// useGameStore) purely so tests can seed an isolated fake store instead of
// touching that real singleton -- see tests/ui/published.test.tsx's
// makeFakeStoreHook.
import { useState } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { useGameStore, type UseGameStore } from '../../game/store';
import { isoFromPuzzleNumber } from '../../game/puzzleDate';
import { SCORING } from '../../game/tuning';
import {
  altmetricPercentile,
  altmetricScore,
  confettiParticlesForTier,
  egregiousnessTierFromSpec,
  fakeDoi,
  headlineFits,
  pickJournal,
  pressForDay,
  substituteEffect,
} from '../../game/published';
import type { PressBlurb } from '../../content/types';
import type { CopyKey } from '../../content/en/copy';
import { issueLabel } from '../masthead';
import { bracketUnit, typographicMinus } from '../format';
import { SUBGROUP_LABEL } from '../components/SpecControls';
import { JournalCover } from '../components/JournalCover';
import { ConfettiLayer } from '../components/ConfettiLayer';
import { staggerStyle, useEnterOnce } from '../hooks/useEnterOnce';
import './Published.css';

// R5.4 fixes this at 3000ms; ConfettiLayer's own reduced-motion gate already
// fully covers R5.6's actual risk (skips the canvas + calls onDone
// immediately, regardless of durationMs) -- reading the token here is
// single-source-of-truth hygiene on top of that, not the only safeguard.
const FALLBACK_DUR_CONFETTI_MS = 3000;

/** Reads --dur-confetti from the cascade rather than retyping R5.4's fixed
 * value (R5.6's own worked example: "read the token ... or [it] will still
 * block ... for reduced-motion users" -- generalized from its stamp example
 * to this sibling duration). Vitest doesn't process CSS under jsdom by
 * default (no `css: true` in vite.config.ts's test block), so
 * getComputedStyle returns '' in tests -- parseFloat('') is NaN, and the
 * guard below falls through to the same fixed 3000 the token declares, with
 * no special mocking needed. */
function readDurConfettiMs(): number {
  if (typeof window === 'undefined') return FALLBACK_DUR_CONFETTI_MS;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--dur-confetti').trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : FALLBACK_DUR_CONFETTI_MS;
}

interface BlurbCardProps {
  blurb: PressBlurb;
  t: (key: CopyKey, params?: Record<string, string | number>) => string;
  /** T35 — DESIGN.md R5.2 site 5's animation hook, and nothing else: its
   * position in the staggered entrance. Published.css multiplies it by
   * --dur-stagger to get this clipping's animation-delay (a custom property,
   * never an inline duration — R5.1 keeps every timing value in tokens.css
   * so reduced motion can collapse it), capped by R5.7. */
  index: number;
}

/* R3.6: a hairline-separated list item, not a bordered card-in-a-grid.
 *
 * T29 pin 8 (owner: "the press blurbs read as generic blocks; make them read
 * as press"). Same three strings, same no-fill/no-shadow law — reordered and
 * re-typeset into a press CLIPPING's anatomy, which is a typographic
 * problem, not a decorative one:
 *   1. the outlet as a masthead line — caps, tracked, --ink, on top, where a
 *      clipping's paper always names itself;
 *   2. a dateline rule under it (the hairline that used to close the block
 *      now opens the quote, exactly as a newspaper rules under its masthead);
 *   3. the blurb as a display-serif pull-quote — unchanged type, but now the
 *      thing the rule points at instead of a paragraph floating under a
 *      label;
 *   4. the SIMULATED PRESS watermark last, hairline-topped and set as a
 *      compliance stamp at the foot of the clipping (§4.4 requires it on
 *      every fake-press asset; it should look like the legal line it is,
 *      not like the item's title, which is where it used to sit). */
function PressCard({ blurb, t, index }: BlurbCardProps) {
  // FIX ROUND 1 — the trigger is the VIEWPORT, not the mount. See
  // src/ui/hooks/useEnterOnce.ts for the measurement that forced this: at
  // 360 every clipping sits below the fold, so a mount-gated entrance ran
  // and finished before the player could possibly see it — the same defect
  // class T35 fixed for the stamp, in the same task.
  const { ref, entered } = useEnterOnce<HTMLLIElement>();
  return (
    <li
      ref={ref}
      className={entered ? 'ph-press-card ph-entered' : 'ph-press-card'}
      style={staggerStyle(index)}
    >
      <p className="ph-press-card__outlet ph-label">{blurb.outlet}</p>
      <p className="ph-press-card__text">{blurb.text}</p>
      <p className="ph-press-card__watermark ph-label">{t('published.simulatedPress')}</p>
    </li>
  );
}

/* Tier 3 only: master spec §4.4's TV-chyron mock, plus the editors-pick copy.
 *
 * T29 pin 8: read as a broadcast LOWER THIRD. R4 sanctions no new treatment
 * for this and none is invented — no fill (R4.1 spends the product's one
 * filled area on the SpecCurve band), no shadow (R4.2), no radius beyond
 * R4.3's 2px. What makes a lower third a lower third without a fill is its
 * ANATOMY: a full-column band, ruled top and bottom, with the badge in its
 * own left-hand channel separated by a vertical hairline, the headline in
 * display serif beside it, and the outlet + SIMULATED stamp as the strap
 * underneath. Every rule here is `--hairline`; `border-inline-start` is a
 * single edge, which is what R4.4/R4.5 permit (R4.5 bars four sides and the
 * `border` shorthand). No §0 registration is required because nothing new is
 * derived: no colour, no fill, no token. */
function ChyronBar({ blurb, t, index }: BlurbCardProps) {
  // Same viewport gate as the press clippings above; the chyron is the last
  // item of the same group, so it keeps the group's next stagger index.
  const { ref, entered } = useEnterOnce<HTMLDivElement>();
  return (
    <div ref={ref} className={entered ? 'ph-chyron ph-entered' : 'ph-chyron'} style={staggerStyle(index)}>
      <p className="ph-chyron__badge ph-label">{t('published.editorsPick')}</p>
      <p className="ph-chyron__text">{blurb.text}</p>
      <p className="ph-chyron__strap">
        <span className="ph-chyron__outlet ph-label">{blurb.outlet}</span>
        <span className="ph-chyron__watermark ph-label">{t('published.simulatedPress')}</span>
      </p>
    </div>
  );
}

export interface PublishedProps {
  /** Defaults to the app's real singleton store hook. Tests inject an
   * isolated `createGameStore()` instance instead (never the real
   * singleton) -- see this file's own header comment. */
  useStore?: UseGameStore;
}

export function Published({ useStore = useGameStore }: PublishedProps = {}) {
  const { content, t } = useLocale();
  const result = useStore((s) => s.result);
  const scenarioIndex = useStore((s) => s.scenarioIndex);
  const puzzleNumberValue = useStore((s) => s.puzzleNumber);
  // gr6-021/gr6-022: read for the DOI's issue label below — a practice day
  // has no issue number to register.
  const practice = useStore((s) => s.practice);
  const archive = useStore((s) => s.archive);

  const [confettiDone, setConfettiDone] = useState(false);
  const openAudit = useStore((s) => s.openAudit);

  // Behind the app-level loading gate (src/ui/App.tsx never mounts a screen
  // until content resolves) -- this narrows the type and is a safety net,
  // not a second, competing loading UI.
  if (!content) return null;

  const scenario = content.scenarios[scenarioIndex];
  const iso = isoFromPuzzleNumber(puzzleNumberValue);
  const tier = egregiousnessTierFromSpec(result?.spec ?? null);
  // result is guaranteed non-null and significant at this screen (store.ts's
  // submit() guard), but the type is nullable -- defend anyway rather than
  // trust a guard this file doesn't own.
  const beta = result?.beta ?? 0;
  const outcome = result?.spec.outcome ?? 0;
  // The scenario's own headline is about ONE outcome, going up. For any other
  // finding, a headline (and clippings) that say what was actually published.
  const fits = headlineFits(scenario.id, outcome, beta);
  const headline = fits
    ? substituteEffect(scenario.headline, beta)
    : t(beta > 0 ? 'published.headlineHigher' : 'published.headlineLower', {
        outcome: scenario.outcomeLabels[outcome],
        treatment: scenario.treatmentLabel,
      });
  const finding = result
    ? [
        `${scenario.outcomeLabels[outcome]}: ${beta > 0 ? '+' : ''}${typographicMinus(beta.toFixed(2))} ${
          result.spec.transform === 'log1p' ? t('lab.logUnit') : bracketUnit(scenario.outcomeUnits[outcome])
        }`,
        t(SUBGROUP_LABEL[result.spec.subgroup]),
      ].join(' · ')
    : null;
  const journal = pickJournal(scenario.journalTags, iso).name;
  // gr6-021: the issue LABEL, not the raw number — a practice day prints an
  // em dash here exactly as it does in the masthead (src/ui/masthead.ts), so
  // the cover can never carry `10.1337/phk.-3`, and a `?practice=1` run can
  // never be mistaken for the real issue it borrows its date from.
  const doi = fakeDoi(issueLabel(puzzleNumberValue, practice && !archive));
  const authors = t('published.authors');
  // Master spec §2.8: "Published (flavor 'career points', separate cosmetic
  // counter) -> +25 career", unconditional on the call's own correctness --
  // reaching this screen at all means `published` was true, so the fixed
  // tuning constant IS this act's career-points award; no scoreDay() call
  // (that function's own cumulative, day-level breakdown belongs to the
  // Summary screen, T17) is needed just to show it here.
  const careerPoints = t('published.careerPoints', { n: SCORING.publishedCareer });
  // Review fix (Important): master spec §2.5's fifth celebration element,
  // "a fake altmetric counter spinning up" -- rendered STATIC (the "spinning
  // up" motion would be an unregistered motion site; DESIGN.md R5.2's list
  // is exhaustive and T35 deliberately left this off it — see Published.css's
  // own note) precisely the way the press-card "sliding in" language was
  // resolved above: a documented precedence note, no animation added. See src/game/published.ts's altmetricScore/
  // altmetricPercentile for the tier-scaling contract.
  const altmetricScoreText = t('published.altmetricScore', { n: altmetricScore(iso, tier) });
  // gr6-086 / final-011 — the token is `{pct}`, not `{n}`. It is the only
  // percentage in a catalog whose every other `{n}` is a count, and the
  // rename could not happen in the catalog alone: a value renamed without
  // this line renders the token raw on the press card. Catalogs x3 and this
  // binding site changed in one commit, which is the only way it is safe.
  const altmetricPercentileText = t('published.altmetricPercentile', { pct: altmetricPercentile(iso, tier) });

  // gr6-091/gr6-064, W7's half: the day's press comes from the ONE audited
  // assembler. This screen used to spell the three seeds itself
  // (`iso`, `${iso}#2`, `${iso}#chyron`), which meant the outlet-dedup
  // pedigree pickPress hands out per slot depended on three string literals
  // in a component — a one-character edit here dropped a slot onto the
  // best-effort `slot === -1` branch and silently restored the same-outlet
  // collision (measured by W6: 0.00% -> 55.05% over 180k cells) with the
  // whole suite green. `pressForDay` owns the seeds, the slot order and the
  // tier-3 chyron rule; this screen just renders what it returns. The two
  // [INTERIM] source-scanning tests in tests/game/published.test.ts that
  // bridged the gap are deleted in this same commit, per their own stated
  // retirement condition.
  const press = fits ? content.press : content.press.filter((b) => !b.scenarioIds?.length);
  const [card1, card2, chyron = null] = pressForDay(press, tier, scenario.id, iso);

  return (
    <div className="ph-published">
      {!confettiDone && (
        <ConfettiLayer
          particles={confettiParticlesForTier(tier)}
          durationMs={readDurConfettiMs()}
          onDone={() => setConfettiDone(true)}
        />
      )}
      <div className="ph-published__cover">
        <JournalCover journal={journal} headline={headline} authors={authors} doi={doi} tier={tier} finding={finding} />
        {/* R1.6: the one place --hack-gold-ink paints characters (confetti's
            marks use plain --hack-gold instead -- see ConfettiLayer). */}
        <p className="ph-published__career">{careerPoints}</p>
        {/* Master spec §2.5's altmetric counter -- static, tier-scaled (R1.6's
            gold list does not include it: ink/muted only, see Published.css). */}
        <div className="ph-altmetric">
          <p className="ph-altmetric__score">{altmetricScoreText}</p>
          <p className="ph-altmetric__percentile">{altmetricPercentileText}</p>
        </div>
        <ul className="ph-press-list">
          <PressCard blurb={card1} t={t} index={0} />
          <PressCard blurb={card2} t={t} index={1} />
        </ul>
        {chyron && <ChyronBar blurb={chyron} t={t} index={2} />}
        <button type="button" className="ph-published__cta ph-focusable ph-label" onClick={openAudit}>
          {t('published.faceTruth')}
        </button>
      </div>
    </div>
  );
}
