// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { CalibrationChart } from '../../src/ui/charts/CalibrationChart';
import type { CalibrationBin } from '../../src/game/statsAgg';
import { copy } from '../../src/content/en/copy';
import { t as translate } from '../../src/i18n/t';

afterEach(cleanup);

const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
  translate(copy, key, params);

const bin = (over: Partial<CalibrationBin>): CalibrationBin => ({
  lo: 0,
  hi: 20,
  said: 0.1,
  real: 0,
  hits: 0,
  n: 1,
  ...over,
});

describe('CalibrationChart', () => {
  it('says how to get a first dot when there are none', () => {
    const { container } = render(<CalibrationChart bins={[]} t={t} />);
    expect(screen.getByText(copy['stats.calibrationEmpty'])).toBeTruthy();
    expect(screen.getByText(copy['stats.calibrationIntro'])).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('prints each bin under the plot and in its accessible name', () => {
    const bins = [bin({ n: 4, hits: 1, real: 0.25 }), bin({ lo: 80, hi: 100, said: 0.9, real: 1, hits: 2, n: 2 })];
    render(<CalibrationChart bins={bins} t={t} />);
    const rows = ['Said 0 to 20%: real 1 of 4', 'Said 80 to 100%: real 2 of 2'];
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(rows);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(rows.join('. '));
    expect(screen.queryByText(copy['stats.calibrationEmpty'])).toBeNull();
  });

  it('places dots by stated confidence and truth rate, on the ideal diagonal when calibrated', () => {
    const { container } = render(
      <CalibrationChart bins={[bin({ lo: 40, hi: 60, said: 0.5, real: 0.5 }), bin({ lo: 80, hi: 100, said: 1, real: 0 })]} t={t} />
    );
    const line = container.querySelector('.ph-calibration__ideal') as SVGLineElement;
    const n = (el: Element, a: string) => Number(el.getAttribute(a));
    const [mid, wrong] = Array.from(container.querySelectorAll('.ph-calibration__dot'));
    expect(n(mid, 'cx')).toBe((n(line, 'x1') + n(line, 'x2')) / 2);
    expect(n(mid, 'cy')).toBe((n(line, 'y1') + n(line, 'y2')) / 2);
    expect(n(wrong, 'cx')).toBe(n(line, 'x2'));
    expect(n(wrong, 'cy')).toBe(n(line, 'y1'));
  });

  it('grows a dot with its number of days, up to a cap', () => {
    const { container } = render(
      <CalibrationChart bins={[bin({ n: 1 }), bin({ lo: 20, n: 9 }), bin({ lo: 40, n: 400 })]} t={t} />
    );
    const r = Array.from(container.querySelectorAll('.ph-calibration__dot')).map((c) => Number(c.getAttribute('r')));
    expect(r[0]).toBeGreaterThanOrEqual(4);
    expect(r[1]).toBeGreaterThan(r[0]);
    expect(r[2]).toBe(12);
  });
});
