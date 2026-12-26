// @vitest-environment jsdom
//
// Past days: the list itself, and playing one from the shell and coming back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within, act } from '@testing-library/react';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import App from '../../src/ui/App';
import ArchiveScreen from '../../src/ui/screens/Archive';
import { AppNavContext, type AppNav } from '../../src/ui/nav';
import { gameStore } from '../../src/game/store';
import { saveDay } from '../../src/game/storage';
import { puzzleNumber } from '../../src/game/daily';
import { copy } from '../../src/content/en/copy';
import type { EngineClient } from '../../src/engine/protocol';

const TODAY = '2026-10-03';
const mocks = vi.hoisted(() => ({ createEngineClient: vi.fn() }));
vi.mock('../../src/game/engineClient', () => ({ createEngineClient: mocks.createEngineClient }));
vi.mock('../../src/game/daily', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/game/daily')>();
  return { ...actual, localIsoDate: (d?: Date) => (d ? actual.localIsoDate(d) : '2026-10-03') };
});

const client: EngineClient = {
  init: vi.fn(async () => ({ scenarioIndex: 0, n: 200 as const })),
  runSpec: vi.fn(async (spec) => ({
    spec,
    n: 200,
    beta: 0.1,
    se: 0.1,
    t: 1,
    p: 0.3,
    ci: [-0.1, 0.3] as [number, number],
    excludedCount: 0,
    valid: true,
  })),
  extend: vi.fn(async () => ({ n: 250 as const })),
  audit: vi.fn(),
  reveal: vi.fn(),
  onCrash: vi.fn(),
};

function nav(): AppNav {
  return { viewStats: vi.fn(), viewArchive: vi.fn(), playPractice: vi.fn(), playDay: vi.fn(), playToday: vi.fn() };
}

async function renderArchive(route = nav()) {
  render(
    <LocaleProvider>
      <AppNavContext.Provider value={route}>
        <ArchiveScreen />
      </AppNavContext.Provider>
    </LocaleProvider>
  );
  await screen.findByRole('heading', { level: 1, name: copy['archive.title'] });
  return route;
}

const dayButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.ph-archive__day'));
const numbers = () => dayButtons().map((b) => Number(b.querySelector('.ph-archive__date')?.textContent?.split('#')[1]));
const dayButton = (n: number) => dayButtons()[numbers().indexOf(n)];

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  mocks.createEngineClient.mockReturnValue(client);
  window.matchMedia = vi.fn(
    (query: string) =>
      ({ media: query, matches: true, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList
  );
  window.scrollTo = vi.fn();
  gameStore.setState({ booted: false, iso: '', screen: 'briefing', practice: false, archive: false, error: null });
});
afterEach(cleanup);

describe('Archive', () => {
  it('lists every past day newest first, without today or the future', async () => {
    await renderArchive();
    const past = puzzleNumber(TODAY) - 1;
    expect(numbers()).toEqual(Array.from({ length: past }, (_, i) => past - i));
    expect(dayButtons()[0].textContent).toContain(`2 · #${past}`);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'October 2026',
      'September 2026',
      'August 2026',
    ]);
  });

  it('marks played days with their score', async () => {
    saveDay('2026-10-01', { mode: 'hack', score: 135, forks: 2, stamp: 'CONFIRMED_NULL', shareString: '' });
    saveDay('2026-09-30', { mode: 'prereg', score: 100, forks: 0, stamp: 'CONFIRMED_NULL', shareString: '' });
    await renderArchive();
    const status = (iso: string) => dayButton(puzzleNumber(iso)).querySelector('.ph-archive__status')?.textContent;
    expect(status('2026-10-01')).toBe('135 points');
    expect(status('2026-09-30')).toBe('100 points');
    expect(status('2026-10-02')).toBe(copy['archive.dayUnplayed']);
  });

  it('plays the picked day, or a practice puzzle', async () => {
    const route = await renderArchive();
    fireEvent.click(dayButton(puzzleNumber('2026-09-15')));
    expect(route.playDay).toHaveBeenCalledWith('2026-09-15');
    fireEvent.click(screen.getByRole('button', { name: copy['summary.playPractice'] }));
    expect(route.playPractice).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['lab', false, true],
    ['audit', false, true],
    ['briefing', false, false],
    ['summary', false, false],
    ['lab', true, false],
  ] as const)('on %s (practice %s) warns about lost progress: %s', async (at, practice, warned) => {
    gameStore.setState({ screen: at, practice });
    await renderArchive();
    expect(screen.queryByTestId('archive-unfinished') !== null).toBe(warned);
  });
});

describe('App: playing off the calendar', () => {
  async function renderApp() {
    render(
      <LocaleProvider>
        <App puzzleNumber={1}>
          <Play />
        </App>
      </LocaleProvider>
    );
    await waitFor(() => expect(gameStore.getState().booted).toBe(true));
    await screen.findByText('P-hackle');
  }

  /** Stands in for the game: the one route back that the Summary offers. */
  function Play() {
    return (
      <AppNavContext.Consumer>
        {(route) => (
          <button type="button" onClick={() => route?.playToday()}>
            to today
          </button>
        )}
      </AppNavContext.Consumer>
    );
  }

  const masthead = () => document.querySelector('.ph-header__masthead') as HTMLElement;

  it('plays a past day under its own label and issue number, then returns to today', async () => {
    await renderApp();
    const todayNumber = puzzleNumber(TODAY);
    expect(screen.queryByTestId('app-practice-marker')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: copy['nav.archive'] }));
    await act(async () => {
      fireEvent.click(dayButton(puzzleNumber('2026-09-15')));
    });
    await screen.findByRole('button', { name: 'to today' });
    expect(gameStore.getState()).toMatchObject({ iso: '2026-09-15', practice: true, archive: true });
    expect(screen.getByTestId('app-practice-marker').textContent).toBe(copy['nav.archiveDay']);
    expect(masthead().textContent).toContain(`No. ${puzzleNumber('2026-09-15')}`);
    expect(screen.queryByTestId('archive-screen')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'to today' }));
    });
    await screen.findByRole('button', { name: 'to today' });
    expect(gameStore.getState()).toMatchObject({ iso: TODAY, practice: false, archive: false });
    expect(screen.queryByTestId('app-practice-marker')).toBeNull();
    expect(masthead().textContent).toContain(`No. ${todayNumber}`);
    // One worker for the session.
    expect(mocks.createEngineClient).toHaveBeenCalledTimes(1);
  });

  it('labels a practice puzzle, with no issue number', async () => {
    await renderApp();
    fireEvent.click(screen.getByRole('button', { name: copy['nav.archive'] }));
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('archive-screen')).getByRole('button', { name: copy['summary.playPractice'] }));
    });
    await screen.findByRole('button', { name: 'to today' });
    expect(gameStore.getState()).toMatchObject({ practice: true, archive: false });
    expect(screen.getByTestId('app-practice-marker').textContent).toBe(copy['nav.practiceMode']);
    expect(masthead().textContent).toContain('No. —');
  });
});
