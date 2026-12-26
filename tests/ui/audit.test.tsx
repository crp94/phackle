// @vitest-environment jsdom
//
// The Audit: checks and a confidence slider, then the seal. The store is the
// real singleton and the engine is the real one, run in-process; the publish
// path only forces the lab's own result to be significant.
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import { ScreenRouter } from '../../src/ui/ScreenRouter';
import { useGameStore, type GameStore } from '../../src/game/store';
import { auditPoints } from '../../src/game/scoring';
import { AUDIT_FRESH_N, AUDIT_SHUFFLES, CONFIDENCE_STEP } from '../../src/game/tuning';
import { copy } from '../../src/content/en/copy';
import { content as en } from '../../src/content/en';
import { createInitialWorkerState, handleRequest, type EngineClient, type Req } from '../../src/engine/protocol';
import type { AuditCheck, AuditResult, PathResult, Spec } from '../../src/engine/types';

const ISO = '2026-09-01';
const CHECKS: AuditCheck[] = ['replicate', 'adjust', 'fresh', 'siblings', 'shuffle'];

function engine(significant: boolean) {
  const state = createInitialWorkerState();
  let id = 0;
  type Body = Req extends infer R ? (R extends Req ? Omit<R, 'id'> : never) : never;
  const ask = async <T,>(body: Body): Promise<T> => {
    const res = handleRequest(state, { ...body, id: ++id } as Req);
    if (!res.ok) throw new Error(res.error);
    return res.data as T;
  };
  const audits: AuditResult[] = [];
  const client = {
    init: vi.fn((iso: string, scenarioCount: number) => ask<never>({ op: 'init', iso, scenarioCount })),
    runSpec: vi.fn(async (spec: Spec) => {
      const result = await ask<PathResult>({ op: 'runSpec', spec });
      return significant ? { ...result, p: 0.01, beta: Math.abs(result.beta), valid: true } : result;
    }),
    extend: vi.fn(() => ask<never>({ op: 'extend' })),
    audit: vi.fn(async (check: AuditCheck, published: Spec | null, last: Spec, explored: Spec[]) => {
      const result = await ask<AuditResult>({ op: 'audit', check, published, last, explored });
      audits.push(result);
      return result;
    }),
    reveal: vi.fn((published: Spec | null, explored: Spec[]) => ask<never>({ op: 'reveal', published, explored })),
    onCrash: vi.fn(),
  } satisfies EngineClient;
  return { client, audits };
}

const harness: { store: GameStore | null } = { store: null };
function Capture() {
  const store = useGameStore((s) => s);
  useEffect(() => {
    harness.store = store;
  }, [store]);
  return null;
}
const live = () => harness.store as GameStore;

/** Boot, work the lab, then publish (through the cover) or report a null. */
async function mount(path: 'submit' | 'abandon') {
  const fake = engine(path === 'submit');
  const view = render(
    <LocaleProvider>
      <Capture />
      <ScreenRouter />
    </LocaleProvider>
  );
  await act(async () => {
    await live().boot(fake.client, ISO, { practice: false, mode: 'hack', scenarioCount: en.scenarios.length });
  });
  act(() => live().openData());
  await act(async () => {
    await live().peekAndExtend();
  });
  await act(async () => {
    if (path === 'submit') await live().submit();
    else await live().abandon();
  });
  if (path === 'submit') {
    fireEvent.click(await screen.findByRole('button', { name: copy['published.faceTruth'] }));
  }
  await screen.findByTestId('audit-screen');
  return { ...fake, view };
}

const checkButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-check]'));
const slider = () => screen.getByRole('slider') as HTMLInputElement;
const seal = () => screen.getByRole('button', { name: copy['audit.seal'] }) as HTMLButtonElement;

async function run(check: AuditCheck) {
  await act(async () => {
    fireEvent.click(checkButtons().find((b) => b.dataset.check === check) as HTMLButtonElement);
  });
}

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = vi.fn(
    (query: string) =>
      ({
        media: query,
        matches: true,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
});
afterEach(cleanup);

describe('spoiler safety', () => {
  it.each(['submit', 'abandon'] as const)('never touches the reveal before sealing (%s)', async (path) => {
    const { client } = await mount(path);
    await run('replicate');
    await run('shuffle');
    fireEvent.change(slider(), { target: { value: '80' } });
    expect(client.reveal).not.toHaveBeenCalled();
    expect(live().reveal).toBeNull();
    expect(live().screen).toBe('audit');
  });
});

describe('sealing', () => {
  it('carries the published spec and the stated confidence into the reveal', async () => {
    const { client } = await mount('submit');
    const published = live().published;
    expect(published).not.toBeNull();
    fireEvent.change(slider(), { target: { value: '85' } });
    await act(async () => {
      fireEvent.click(seal());
    });
    await waitFor(() => expect(live().screen).toBe('reveal'));
    expect(client.reveal).toHaveBeenCalledTimes(1);
    expect(client.reveal.mock.calls[0][0]).toEqual(published);
    expect(live().confidence).toBe(0.85);
    expect(live().call).toBe('real');
  });

  it('sends no published spec after a null report', async () => {
    const { client } = await mount('abandon');
    await act(async () => {
      fireEvent.click(seal());
    });
    await waitFor(() => expect(live().screen).toBe('reveal'));
    expect(client.reveal.mock.calls[0][0]).toBeNull();
    expect(live().confidence).toBe(0.5);
    expect(live().call).toBeNull();
  });

  it('does not double fire while the reveal is in flight', async () => {
    const { client } = await mount('abandon');
    client.reveal.mockImplementation(() => new Promise<never>(() => {}));
    await act(async () => {
      fireEvent.click(seal());
    });
    expect(seal().disabled).toBe(true);
    expect(slider().disabled).toBe(true);
    expect(checkButtons().every((b) => b.disabled)).toBe(true);
    fireEvent.click(seal());
    expect(client.reveal).toHaveBeenCalledTimes(1);
  });

  it('does not double fire while a check is in flight', async () => {
    const { client } = await mount('abandon');
    client.audit.mockImplementation(() => new Promise<never>(() => {}));
    await run('adjust');
    fireEvent.click(checkButtons()[0]);
    fireEvent.click(seal());
    expect(client.audit).toHaveBeenCalledTimes(1);
    expect(client.reveal).not.toHaveBeenCalled();
  });
});

describe('the checks', () => {
  it('offers five, and the menu disappears after two picks', async () => {
    const { client } = await mount('submit');
    expect(checkButtons().map((b) => b.dataset.check)).toEqual(CHECKS);
    expect(screen.getByText('Pick 2 of these 5 checks, then say how sure you are.')).toBeTruthy();

    await run('adjust');
    expect(checkButtons().map((b) => b.dataset.check)).toEqual(CHECKS.filter((c) => c !== 'adjust'));
    expect(screen.getByText('Checks left: 1')).toBeTruthy();

    await run('siblings');
    expect(checkButtons()).toHaveLength(0);
    expect(screen.getByText('Checks left: 0')).toBeTruthy();
    expect(screen.getAllByTestId('audit-result')).toHaveLength(2);
    expect(client.audit).toHaveBeenCalledTimes(2);
    expect(seal().disabled).toBe(false);
  });

  it('moves focus to the results after a pick', async () => {
    await mount('abandon');
    await run('adjust');
    const region = screen.getByTestId('audit-result').parentElement as HTMLElement;
    expect(region.getAttribute('aria-live')).toBe('polite');
    await waitFor(() => expect(document.activeElement).toBe(region));
  });

  describe.each(['submit', 'abandon'] as const)('results after %s', (path) => {
    it.each(CHECKS)('%s renders what the engine returned', async (check) => {
      const { audits } = await mount(path);
      const scenario = en.scenarios[live().scenarioIndex];
      await run(check);

      const card = screen.getByTestId('audit-result');
      const title = copy[`audit.${check}`];
      expect(card.querySelector('h2')?.textContent).toBe(title);
      expect(card.textContent).toContain(copy[`audit.${check}Read`]);
      expect(card.textContent).not.toMatch(/\{\w+\}|NaN|undefined/);
      const lines = Array.from(card.querySelectorAll('.ph-audit__line')).map((l) => l.textContent ?? '');
      const result = audits[0];
      const outcomes = path === 'submit' ? [live().published!.outcome] : [0, 1, 2, 3];

      if (result.check === 'siblings') {
        expect(result.rows.map((r) => r.outcome)).toEqual(outcomes);
        expect(lines).toEqual(
          result.rows.map(
            (r) =>
              `${scenario.outcomeLabels[r.outcome]}: ${r.up} of ${r.total} analyses find a significant increase, ${r.down} a significant decrease.`
          )
        );
      } else if (result.check === 'shuffle') {
        expect(lines).toHaveLength(1);
        expect(lines[0].startsWith(live().published ? 'Your published result' : 'Your best result')).toBe(true);
        expect(lines[0]).toContain(`(${result.tried} analyses)`);
        expect(lines[0]).toContain(`about ${Math.max(1, Math.round(result.adjustedP * 100))}% of the time`);
        expect(lines[0]).toContain(result.bestP < 0.001 ? copy['lab.pBelow'] : result.bestP.toFixed(3));
      } else {
        expect(result.fits.map((f) => f.outcome)).toEqual(outcomes);
        expect(lines).toHaveLength(outcomes.length);
        result.fits.forEach((f, i) => {
          expect(lines[i]).toContain(scenario.outcomeLabels[f.outcome]);
          expect(lines[i]).toContain(f.beta.toFixed(2).replace('-', '−'));
          expect(lines[i]).toContain(`n = ${f.n}`);
        });
      }
    });
  });

  it('names the sample sizes and covariates on the menu', async () => {
    await mount('abandon');
    const scenario = en.scenarios[live().scenarioIndex];
    const text = screen.getByTestId('audit-screen').textContent ?? '';
    expect(text).toContain(`${AUDIT_FRESH_N} new participants`);
    expect(text).toContain(`at random ${AUDIT_SHUFFLES} times`);
    expect(text).toContain(scenario.covariateLabels.income);
    expect(text).toContain(scenario.covariateLabels.risk);
  });
});

describe('the confidence slider', () => {
  it('is a labelled native range from 0 to 100, so it is keyboard operable', async () => {
    await mount('abandon');
    const input = screen.getByLabelText(copy['audit.askNull']) as HTMLInputElement;
    expect(input).toBe(slider());
    expect(input.tagName).toBe('INPUT');
    expect(input.type).toBe('range');
    expect([input.min, input.max, input.step, input.value]).toEqual(['0', '100', String(CONFIDENCE_STEP), '50']);
    expect(input.tabIndex).toBe(0);
    input.focus();
    expect(document.activeElement).toBe(input);
    for (const button of [...checkButtons(), seal()]) expect(button.tagName).toBe('BUTTON');
  });

  it('shows the payoff auditPoints gives at each percentage', async () => {
    await mount('abandon');
    const signed = (n: number) => `${n > 0 ? '+' : ''}${String(n).replace('-', '−')}`;
    for (const percent of [0, 25, 50, 70, 95, 100]) {
      fireEvent.change(slider(), { target: { value: String(percent) } });
      expect(slider().getAttribute('aria-valuetext')).toBe(`${percent}%`);
      expect(
        screen.getByText(copy['audit.payoffReal'].replace('{pts}', signed(auditPoints(percent / 100, true))))
      ).toBeTruthy();
      expect(
        screen.getByText(copy['audit.payoffNot'].replace('{pts}', signed(auditPoints(percent / 100, false))))
      ).toBeTruthy();
    }
  });
});

describe('wording and structure', () => {
  it('asks about the finding after publishing', async () => {
    await mount('submit');
    const scenario = en.scenarios[live().scenarioIndex];
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy['audit.promptPublished']);
    expect(screen.getByLabelText(copy['audit.askPublished'])).toBe(slider());
    expect(
      screen.getByText(copy['audit.meansHigher'].replace('{outcome}', scenario.outcomeLabels[live().published!.outcome]))
    ).toBeTruthy();
  });

  it('asks whether anything was there after a null report', async () => {
    await mount('abandon');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(copy['audit.promptNull']);
    expect(screen.getByLabelText(copy['audit.askNull'])).toBe(slider());
    expect(screen.queryByText(copy['audit.askPublished'])).toBeNull();
    expect(document.body.textContent).not.toContain('Real means');
  });

  it('has one h1, result headings under it, and no dialog', async () => {
    await mount('abandon');
    await run('adjust');
    await run('fresh');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('heading').map((h) => h.tagName)).toEqual(['H1', 'H2', 'H2']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
