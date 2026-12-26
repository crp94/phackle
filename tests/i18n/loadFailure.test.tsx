// @vitest-environment jsdom
// What happens when a language bundle cannot be downloaded.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LocaleProvider, useLocale } from '../../src/i18n/LocaleProvider';
import { LOAD_FAILED } from '../../src/i18n/loadFailed';
import App from '../../src/ui/App';
import { loadState } from '../../src/game/storage';
import { content as en } from '../../src/content/en';

const getContent = vi.hoisted(() => vi.fn());
vi.mock('../../src/content', () => ({ getContent }));

function Probe() {
  const { locale, content, loadFailed, setLocale } = useLocale();
  return (
    <button onClick={() => setLocale('it')}>{`${locale} ${content ? 'ready' : 'empty'} ${loadFailed}`}</button>
  );
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

it('keeps the current language when a switch fails', async () => {
  getContent.mockImplementation((l: string) => (l === 'en' ? Promise.resolve(en) : Promise.reject(new Error('offline'))));
  render(
    <LocaleProvider>
      <Probe />
    </LocaleProvider>
  );
  await screen.findByText('en ready false');
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('it empty false');
  await waitFor(() => expect(screen.getByRole('button').textContent).toBe('en ready false'));
  expect(loadState().settings.locale).toBe('en');
});

it('says so in three languages, with a reload button, when nothing loads', async () => {
  getContent.mockRejectedValue(new Error('offline'));
  render(
    <LocaleProvider>
      <App puzzleNumber={1} />
    </LocaleProvider>
  );
  const alert = await screen.findByRole('alert');
  for (const { lang, text } of LOAD_FAILED) {
    expect(alert.querySelector(`[lang="${lang}"]`)?.textContent).toBe(text);
  }
  expect(screen.getByRole('button').textContent).toBe('Reload / Ricarica / Recargar');
});
