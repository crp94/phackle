// @vitest-environment jsdom
// The language addresses: what is served, and what the app does on them.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { languagePage, notFoundPage, sitemap } from '../../scripts/languagePages';
import { AVAILABLE_LOCALES } from '../../src/i18n/locale';
import { LocaleProvider, useLocale } from '../../src/i18n/LocaleProvider';
import { localeFromPath, ORIGIN, PAGES } from '../../src/i18n/pages';
import { loadState, saveSettings } from '../../src/game/storage';
import { content as en } from '../../src/content/en';

const getContent = vi.hoisted(() => vi.fn());
vi.mock('../../src/content', () => ({ getContent }));

const source = readFileSync('index.html', 'utf8');
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const meta = (doc: Document, selector: string) => doc.querySelector(selector)?.getAttribute('content');
const alternates = (doc: Document) =>
  [...doc.querySelectorAll('link[rel="alternate"]')].map((l) => [l.getAttribute('hreflang'), l.getAttribute('href')]);

describe('served pages', () => {
  it.each(AVAILABLE_LOCALES)('%s: names its language, title, description and own address', (locale) => {
    // The root is index.html as written, so it is read without the build step.
    const doc = parse(locale === 'en' ? source : languagePage(source, locale));
    const { title, description, path } = PAGES[locale];
    expect(doc.documentElement.lang).toBe(locale);
    expect(doc.title).toBe(title);
    expect(meta(doc, 'meta[name="description"]')).toBe(description);
    expect(meta(doc, 'meta[property="og:title"]')).toBe(title);
    expect(meta(doc, 'meta[property="og:description"]')).toBe(description);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(ORIGIN + path);
    expect(alternates(doc)).toEqual([
      ['en', `${ORIGIN}/`],
      ['it', `${ORIGIN}/it`],
      ['es', `${ORIGIN}/es`],
      ['x-default', `${ORIGIN}/`],
    ]);
  });

  it('stops the build when a tag it should translate is missing', () => {
    expect(() => languagePage(source.replace(/<title>.*<\/title>/, ''), 'es')).toThrow(/expected one match/);
  });

  it('keeps the page for unknown addresses out of search', () => {
    const doc = parse(notFoundPage(source));
    expect(meta(doc, 'meta[name="robots"]')).toBe('noindex');
    expect(doc.querySelector('link[rel="canonical"], link[rel="alternate"]')).toBeNull();
  });

  it('lists exactly the three pages, and robots.txt points to the list', () => {
    const doc = new DOMParser().parseFromString(sitemap(), 'application/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect([...doc.getElementsByTagName('loc')].map((l) => l.textContent)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/it`,
      `${ORIGIN}/es`,
    ]);
    expect(readFileSync('public/robots.txt', 'utf8')).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(existsSync('public/sitemap.xml'), 'a static copy would shadow the built one').toBe(false);
  });

  it('routes only the language addresses, with no catch-all', () => {
    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'));
    expect(rewrites).toEqual(['it', 'es'].map((l) => ({ source: `/${l}`, destination: `/${l}.html` })));
  });
});

describe('localeFromPath', () => {
  it.each([
    ['/es', 'es'],
    ['/it/', 'it'],
    ['/es.html', 'es'],
    ['/', null],
    ['/en', null],
    ['/esp', null],
    ['/es/x', null],
  ])('%s -> %s', (path, want) => expect(localeFromPath(path)).toBe(want));
});

describe('the app on a language address', () => {
  function Probe() {
    const { locale, content, setLocale } = useLocale();
    return (
      <>
        <output>{`${locale} ${content ? 'ready' : 'empty'}`}</output>
        {AVAILABLE_LOCALES.map((l) => (
          <button key={l} onClick={() => setLocale(l)}>
            {l}
          </button>
        ))}
      </>
    );
  }
  const status = (text: string) => waitFor(() => expect(screen.getByRole('status').textContent).toBe(text));
  function open(address: string) {
    window.history.replaceState(null, '', address);
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>
    );
  }
  const saved = () => loadState().settings.locale;

  beforeEach(() => {
    window.localStorage.clear();
    getContent.mockResolvedValue(en);
  });
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('shows the language of the address without saving it as a choice', async () => {
    open('/es');
    await status('es ready');
    expect(document.title).toBe(PAGES.es.title);
    expect(saved()).toBeUndefined();
  });

  it('wins over a saved choice for the visit, and leaves that choice alone', async () => {
    saveSettings({ locale: 'it' });
    open('/es');
    await status('es ready');
    expect(saved()).toBe('it');
  });

  it('follows a switch, keeping the query, so a reload does not undo it', async () => {
    open('/es?practice=1');
    await status('es ready');
    fireEvent.click(screen.getByText('it'));
    await status('it ready');
    expect(window.location.pathname + window.location.search).toBe('/it?practice=1');
    fireEvent.click(screen.getByText('en'));
    await status('en ready');
    expect(window.location.pathname).toBe('/');
    expect(saved()).toBe('en');
  });

  it('never moves a player off the root', async () => {
    saveSettings({ locale: 'es' });
    open('/');
    await status('es ready');
    fireEvent.click(screen.getByText('it'));
    await status('it ready');
    expect(window.location.pathname).toBe('/');
  });

  it('undoes a failed switch completely: address, language and saved choice', async () => {
    saveSettings({ locale: 'en' });
    getContent.mockImplementation((l: string) => (l === 'es' ? Promise.resolve(en) : Promise.reject(new Error('offline'))));
    open('/es');
    await status('es ready');
    fireEvent.click(screen.getByText('it'));
    await status('es ready');
    expect(window.location.pathname).toBe('/es');
    expect(saved()).toBe('en');
  });

  it('keeps a choice confirmed on the page when a later switch fails', async () => {
    saveSettings({ locale: 'it' });
    getContent.mockImplementation((l: string) => (l === 'es' ? Promise.resolve(en) : Promise.reject(new Error('offline'))));
    open('/es');
    await status('es ready');
    fireEvent.click(screen.getByText('es'));
    fireEvent.click(screen.getByText('en'));
    await status('en empty');
    await status('es ready');
    expect(saved()).toBe('es');
  });
});
