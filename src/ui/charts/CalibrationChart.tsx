// Stated confidence against how often it was right. One series, so no legend;
// the same numbers are printed under the plot, so nothing depends on hovering
// or on reading a dot's size.
import type { CalibrationBin } from '../../game/statsAgg';
import type { TFunction } from '../../i18n/t';
import './CalibrationChart.css';

const SIZE = 240;
const PAD_LEFT = 44;
const PAD_TOP = 12;
const PAD_RIGHT = 12;
const PAD_BOTTOM = 44;
const TICKS = [0, 0.5, 1];

const x = (v: number) => PAD_LEFT + v * SIZE;
const y = (v: number) => PAD_TOP + (1 - v) * SIZE;
/** Area grows with the number of days, between 4 and 12px of radius. */
const radius = (n: number) => Math.min(12, 3 + Math.sqrt(n) * 1.5);

export function CalibrationChart({ bins, t }: { bins: CalibrationBin[]; t: TFunction }) {
  const rows = bins.map((b) => ({ ...b, label: t('stats.calibrationRow', { lo: b.lo, hi: b.hi, k: b.hits, n: b.n }) }));
  return (
    <div data-testid="calibration">
      <p className="ph-calibration__text">{t('stats.calibrationIntro')}</p>
      {rows.length === 0 ? (
        <p className="ph-calibration__text">{t('stats.calibrationEmpty')}</p>
      ) : (
        <>
          <svg
            className="ph-calibration__plot"
            viewBox={`0 0 ${PAD_LEFT + SIZE + PAD_RIGHT} ${PAD_TOP + SIZE + PAD_BOTTOM}`}
            role="img"
            aria-label={rows.map((r) => r.label).join('. ')}
          >
            {TICKS.map((v) => (
              <g key={v}>
                <line className="ph-calibration__grid" x1={x(0)} x2={x(1)} y1={y(v)} y2={y(v)} />
                <text className="ph-calibration__tick" x={x(0) - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
                  {v * 100}%
                </text>
                <text className="ph-calibration__tick" x={x(v)} y={y(0) + 18} textAnchor={v === 1 ? 'end' : v === 0 ? 'start' : 'middle'}>
                  {v * 100}%
                </text>
              </g>
            ))}
            <line className="ph-calibration__ideal" x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} />
            <text className="ph-calibration__tick" x={x(0.5)} y={y(0) + 36} textAnchor="middle">
              {t('stats.calibrationX')}
            </text>
            <text className="ph-calibration__tick" x={x(0) + 6} y={y(1) + 14}>
              {t('stats.calibrationY')}
            </text>
            {rows.map((r) => (
              <circle key={r.lo} className="ph-calibration__dot" cx={x(r.said)} cy={y(r.real)} r={radius(r.n)}>
                <title>{r.label}</title>
              </circle>
            ))}
          </svg>
          <ul className="ph-calibration__rows" role="list">
            {rows.map((r) => (
              <li key={r.lo}>{r.label}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
