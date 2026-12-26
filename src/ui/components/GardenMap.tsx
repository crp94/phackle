// The garden of forking paths, as a map: one cell per possible analysis, the
// ones the player has looked at filled in. Rows are outcome x subgroup, columns
// are the remaining settings, so related analyses sit together.
//
// It shows ONLY what the player has already seen on the dial. The unlit cells
// say nothing about their p-values, or the map would give the day away.
import { useMemo } from 'react';
import { useLocale } from '../../i18n/LocaleProvider';
import { AXES, allSpecs, specKey } from '../../engine/specGrid';
import type { Spec } from '../../engine/types';
import type { ResultLogEntry } from '../../game/store';
import './GardenMap.css';

const COLS = AXES.covariates.length * AXES.exclusion.length * AXES.transform.length * AXES.tails.length;
const ROWS = AXES.outcome.length * AXES.subgroup.length;
const TOTAL = COLS * ROWS;
const CELL = 6;
const FILL = 5;

function cellOf(spec: Spec): { x: number; y: number } {
  const cov = AXES.covariates.findIndex((c) => c.income === spec.covariates.income && c.risk === spec.covariates.risk);
  const y = spec.outcome * AXES.subgroup.length + AXES.subgroup.indexOf(spec.subgroup);
  const x =
    ((cov * AXES.exclusion.length + AXES.exclusion.indexOf(spec.exclusion)) * AXES.transform.length +
      AXES.transform.indexOf(spec.transform)) *
      AXES.tails.length +
    AXES.tails.indexOf(spec.tails);
  return { x, y };
}

const CELL_BY_KEY = new Map(allSpecs().map((spec) => [specKey(spec), cellOf(spec)]));

export interface GardenMapProps {
  /** Every result shown so far, oldest first, the current one last. */
  seen: ResultLogEntry[];
}

export function GardenMap({ seen }: GardenMapProps) {
  const { t } = useLocale();
  const cells = useMemo(() => {
    const byCell = new Map<string, { x: number; y: number; sig: boolean }>();
    for (const { key, p, valid } of seen) {
      const at = CELL_BY_KEY.get(key);
      if (at) byCell.set(key, { ...at, sig: valid && p < 0.05 });
    }
    return [...byCell.values()];
  }, [seen]);
  const label = t('lab.gardenLabel', {
    k: cells.length,
    total: TOTAL,
    sig: cells.filter((c) => c.sig).length,
  });
  return (
    <figure className="ph-garden" data-testid="garden-map">
      <svg viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} role="img" aria-label={label}>
        <defs>
          <pattern id="ph-garden-cell" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
            <rect className="ph-garden__cell" width={FILL} height={FILL} />
          </pattern>
        </defs>
        <rect width={COLS * CELL} height={ROWS * CELL} fill="url(#ph-garden-cell)" />
        {cells.map((c) => (
          <rect
            key={`${c.x},${c.y}`}
            className={c.sig ? 'ph-garden__seen ph-garden__seen--sig' : 'ph-garden__seen'}
            x={c.x * CELL}
            y={c.y * CELL}
            width={FILL}
            height={FILL}
          />
        ))}
      </svg>
      <figcaption className="ph-garden__caption">
        {label}. {t('lab.gardenHint')}
      </figcaption>
    </figure>
  );
}
