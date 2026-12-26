// The Audit: between the celebration and the truth, the player investigates
// their own result with AUDIT_PICKS of five checks, then states how likely it
// is to be real. That number is what the day is mostly scored on.
import { useRef, useState } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { useGameStore } from '../../game/store';
import { auditPoints } from '../../game/scoring';
import { AUDIT_FRESH_N, AUDIT_PICKS, AUDIT_SHUFFLES, CONFIDENCE_STEP } from '../../game/tuning';
import type { AuditCheck, AuditFit, AuditResult } from '../../engine/types';
import type { Scenario } from '../../content/types';
import type { CopyKey } from '../../content/en/copy';
import { bracketUnit, formatP, typographicMinus } from '../format';
import './Audit.css';

const CHECKS: { id: AuditCheck; title: CopyKey; read: CopyKey }[] = [
  { id: 'replicate', title: 'audit.replicate', read: 'audit.replicateRead' },
  { id: 'adjust', title: 'audit.adjust', read: 'audit.adjustRead' },
  { id: 'fresh', title: 'audit.fresh', read: 'audit.freshRead' },
  { id: 'siblings', title: 'audit.siblings', read: 'audit.siblingsRead' },
  { id: 'shuffle', title: 'audit.shuffle', read: 'audit.shuffleRead' },
];

const num = (v: number) => typographicMinus(v.toFixed(2));

const shufflePct = (p: number) => Math.max(1, Math.round(p * 100));

function Findings({ result, scenario, published }: { result: AuditResult; scenario: Scenario; published: boolean }) {
  const { t } = useLocale();
  function fitLine(f: AuditFit): string {
    return t('audit.fit', {
      outcome: scenario.outcomeLabels[f.outcome],
      beta: num(f.beta),
      unit: f.log ? t('lab.logUnit') : bracketUnit(scenario.outcomeUnits[f.outcome]),
      lo: num(f.ci[0]),
      hi: num(f.ci[1]),
      p: formatP(f.p, t),
      n: f.n,
    });
  }
  const lines =
    result.check === 'siblings'
      ? result.rows.map((r) =>
          t('audit.siblingsResult', { outcome: scenario.outcomeLabels[r.outcome], up: r.up, down: r.down, total: r.total })
        )
      : result.check === 'shuffle'
        ? [
            published
              ? t('audit.shuffleResultPublished', { p: formatP(result.bestP, t), tried: result.tried, pct: shufflePct(result.adjustedP) })
              : t('audit.shuffleResult', { p: formatP(result.bestP, t), tried: result.tried, pct: shufflePct(result.adjustedP) }),
          ]
        : result.fits.map(fitLine);
  return (
    <ul className="ph-audit__lines" role="list">
      {lines.map((line) => (
        <li key={line} className="ph-audit__line">
          {line}
        </li>
      ))}
    </ul>
  );
}

export function Audit() {
  const { content, t } = useLocale();
  const published = useGameStore((s) => s.published);
  const beta = useGameStore((s) => s.result?.beta ?? 0);
  const audits = useGameStore((s) => s.audits);
  const pending = useGameStore((s) => s.pending);
  const scenarioIndex = useGameStore((s) => s.scenarioIndex);
  const runCheck = useGameStore((s) => s.runCheck);
  const makeCall = useGameStore((s) => s.makeCall);
  const [percent, setPercent] = useState(50);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const scenario = content?.scenarios[scenarioIndex];
  if (!scenario) return null;

  const left = AUDIT_PICKS - audits.length;
  const confidence = percent / 100;
  const pts = (claimTrue: boolean) => {
    const points = auditPoints(confidence, claimTrue);
    return `${points > 0 ? '+' : ''}${typographicMinus(String(points))}`;
  };

  const offers: Record<AuditCheck, string> = {
    replicate: t('audit.replicateSub', { n: AUDIT_FRESH_N }),
    adjust: t('audit.adjustSub', { income: scenario.covariateLabels.income, risk: scenario.covariateLabels.risk }),
    fresh: t('audit.freshSub', { n: AUDIT_FRESH_N }),
    siblings: t('audit.siblingsSub'),
    shuffle: t('audit.shuffleSub', { n: AUDIT_SHUFFLES }),
  };

  async function pick(check: AuditCheck) {
    await runCheck(check);
    // The pressed button is gone or disabled now; put focus on what it bought.
    resultsRef.current?.focus();
  }

  return (
    <section className="ph-page ph-page--titled" data-testid="audit-screen">
      <p className="ph-audit__eyebrow ph-label">{t('audit.title')}</p>
      <h1 className="ph-audit__prompt">{t(published ? 'audit.promptPublished' : 'audit.promptNull')}</h1>
      <p className="ph-audit__note">
        {left === AUDIT_PICKS ? t('audit.picks', { n: AUDIT_PICKS }) : t('audit.left', { n: left })}
      </p>

      <div ref={resultsRef} tabIndex={-1} className="ph-focusable" aria-live="polite">
        {audits.map((result) => {
          const check = CHECKS.find((c) => c.id === result.check);
          return check ? (
            <article key={check.id} className="ph-audit__result" data-testid="audit-result">
              <h2 className="ph-audit__result-title">{t(check.title)}</h2>
              <Findings result={result} scenario={scenario} published={published !== null} />
              <p className="ph-audit__note">{t(check.read)}</p>
            </article>
          ) : null;
        })}
      </div>

      {left > 0 ? (
        <ul className="ph-audit__checks" role="list">
          {CHECKS.filter((c) => !audits.some((a) => a.check === c.id)).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="ph-audit__check ph-focusable"
                data-check={c.id}
                disabled={pending}
                onClick={() => void pick(c.id)}
              >
                <span className="ph-audit__check-title">{t(c.title)}</span>
                <span className="ph-audit__check-sub">
                  {offers[c.id]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="ph-audit__verdict">
        <label className="ph-audit__ask" htmlFor="ph-audit-confidence">
          {t(published ? 'audit.askPublished' : 'audit.askNull')}
        </label>
        {published ? (
          <p className="ph-audit__note">
            {t(beta > 0 ? 'audit.meansHigher' : 'audit.meansLower', { outcome: scenario.outcomeLabels[published.outcome] })}
          </p>
        ) : null}
        <p className="ph-audit__note">{t('audit.baseRate')}</p>
        <p className="ph-audit__percent" aria-hidden="true">
          {percent}%
        </p>
        <input
          id="ph-audit-confidence"
          type="range"
          className="ph-audit__slider ph-focusable"
          min={0}
          max={100}
          step={CONFIDENCE_STEP}
          value={percent}
          aria-valuetext={`${percent}%`}
          disabled={pending}
          onChange={(e) => setPercent(Number(e.target.value))}
        />
        <p className="ph-audit__payoff">
          <span>{t('audit.payoffReal', { pts: pts(true) })}</span>
          <span>{t('audit.payoffNot', { pts: pts(false) })}</span>
        </p>
        <p className="ph-audit__note">{t('audit.scoring')}</p>
        <button
          type="button"
          className="ph-audit__seal ph-focusable"
          disabled={pending}
          onClick={() => void makeCall(confidence)}
        >
          {t('audit.seal')}
        </button>
      </div>
    </section>
  );
}
