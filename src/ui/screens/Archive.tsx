// Past days and practice: the ways to keep playing without touching the
// streak or the stats. Everything started here boots as `practice`.
import { useMemo } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { useGameStore } from '../../game/store';
import { loadState } from '../../game/storage';
import { localIsoDate, puzzleNumber } from '../../game/daily';
import { isoFromPuzzleNumber } from '../../game/puzzleDate';
import { useAppNav } from '../nav';
import './Archive.css';

/** Bare dates are UTC midnight, so they are formatted in UTC. */
function monthLabel(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}

export default function ArchiveScreen({ onClose }: { onClose?: () => void }) {
  const { t, locale } = useLocale();
  const nav = useAppNav();
  const unfinished = useGameStore(
    (s) => !s.practice && s.screen !== 'briefing' && s.screen !== 'reveal' && s.screen !== 'summary'
  );
  const history = useMemo(() => loadState().history, []);
  const months = useMemo(() => {
    const out: { month: string; days: { n: number; iso: string }[] }[] = [];
    for (let n = puzzleNumber(localIsoDate()) - 1; n >= 1; n--) {
      const iso = isoFromPuzzleNumber(n);
      const month = iso.slice(0, 7);
      if (out.length === 0 || out[out.length - 1].month !== month) out.push({ month, days: [] });
      out[out.length - 1].days.push({ n, iso });
    }
    return out;
  }, []);

  return (
    <section className="ph-page" data-testid="archive-screen">
      <h1 className="ph-archive__title">{t('archive.title')}</h1>
      <p className="ph-archive__text">{t('archive.intro')}</p>
      {unfinished ? (
        <p className="ph-archive__text" role="note" data-testid="archive-unfinished">
          {t('archive.unfinished')}
        </p>
      ) : null}
      <p className="ph-archive__text">{t('archive.practiceIntro')}</p>
      <button type="button" className="ph-archive__practice ph-focusable" onClick={() => nav?.playPractice()}>
        {t('summary.playPractice')}
      </button>
      {months.map(({ month, days }) => (
        <section key={month}>
          <h2 className="ph-archive__month">{monthLabel(days[0].iso, locale)}</h2>
          <ul className="ph-archive__days" role="list">
            {days.map(({ n, iso }) => {
              const record = history[iso]?.hack ?? history[iso]?.prereg;
              return (
                <li key={iso}>
                  <button type="button" className="ph-archive__day ph-focusable" onClick={() => nav?.playDay(iso)}>
                    <span className="ph-archive__date">
                      {Number(iso.slice(8))} · #{n}
                    </span>
                    <span className="ph-archive__status">
                      {record ? t('archive.dayScore', { score: record.score }) : t('archive.dayUnplayed')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {onClose && (
        <button type="button" className="ph-close ph-focusable" onClick={onClose}>
          {t('stats.close')}
        </button>
      )}
    </section>
  );
}
