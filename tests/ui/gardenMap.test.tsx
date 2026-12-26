// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import { GardenMap } from '../../src/ui/components/GardenMap';
import { allSpecs, specKey } from '../../src/engine/specGrid';
import { copy } from '../../src/content/en/copy';
import type { ResultLogEntry } from '../../src/game/store';

afterEach(cleanup);

const specs = allSpecs();
const entry = (i: number, p = 0.5, valid = true): ResultLogEntry => ({ key: specKey(specs[i]), p, valid });

async function draw(seen: ResultLogEntry[]) {
  const { container } = render(
    <LocaleProvider>
      <GardenMap seen={seen} />
    </LocaleProvider>
  );
  await screen.findByText(copy['lab.gardenHint'], { exact: false });
  return {
    label: screen.getByRole('img').getAttribute('aria-label'),
    cells: Array.from(container.querySelectorAll('.ph-garden__seen')),
    sig: container.querySelectorAll('.ph-garden__seen--sig').length,
    caption: container.querySelector('figcaption')?.textContent,
  };
}

const label = (k: number, sig: number) => `${k} of ${specs.length} analyses seen, ${sig} below 0.05`;

describe('GardenMap', () => {
  it('fills nothing before anything is seen', async () => {
    const map = await draw([]);
    expect(map.cells).toHaveLength(0);
    expect(map.label).toBe(label(0, 0));
    expect(map.caption).toBe(`${label(0, 0)}. ${copy['lab.gardenHint']}`);
  });

  it('marks significance only for valid results below 0.05', async () => {
    const map = await draw([entry(0, 0.01), entry(1, 0.05), entry(2, 0.01, false), entry(3, 0.8)]);
    expect(map.cells).toHaveLength(4);
    expect(map.sig).toBe(1);
    expect(map.label).toBe(label(4, 1));
  });

  it('keeps one cell per analysis, with its latest result', async () => {
    const map = await draw([entry(0, 0.2), entry(0, 0.01)]);
    expect(map.cells).toHaveLength(1);
    expect(map.sig).toBe(1);
    expect(map.label).toBe(label(1, 1));
  });

  it('gives every analysis its own cell inside the figure', async () => {
    const map = await draw(specs.map((_, i) => entry(i)));
    const at = map.cells.map((c) => `${c.getAttribute('x')},${c.getAttribute('y')}`);
    expect(new Set(at).size).toBe(specs.length);
    const [, , width, height] = screen.getByRole('img').getAttribute('viewBox')!.split(' ').map(Number);
    for (const c of map.cells) {
      expect(Number(c.getAttribute('x'))).toBeLessThan(width);
      expect(Number(c.getAttribute('y'))).toBeLessThan(height);
    }
  });
});
