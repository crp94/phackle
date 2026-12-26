// React binding for the locale layer (delta spec i18n §2-3), extended (task
// T5) to also own the theme setting. Owns: which locale/theme is active,
// loading the locale's content, persisting an explicit switch of either, and
// keeping <html lang> and <html data-theme> in sync. UI components never
// touch navigator.language, matchMedia, localStorage, <html lang> or
// <html data-theme> directly — they go through useLocale().
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Locale } from '../engine/types';
import type { LocaleContent } from '../content/types';
import type { CopyKey } from '../content/en/copy';
import { detectLocale } from './locale';
import { localeFromPath, PAGES } from './pages';
import { t as translate } from './t';
import { getContent } from '../content';
import { loadState, saveSettings } from '../game/storage';

// T13 (storage.ts) is the canonical, SINGLE persistence layer for
// locale/theme — versioned `phackle.v1`. storage.ts's own loadState() folds
// this file's former interim key (`phackle.settings`, T4/T5) in and REMOVES
// it the first time anything is loaded. The four functions below delegate
// straight to storage.ts's loadState()/saveSettings(); nothing here ever
// reads or writes `phackle.settings` directly, so the retired key stays
// retired — an earlier draft of this delegation also mirrored explicit
// writes back into `phackle.settings` (to keep two pre-existing tests'
// literal assertions passing unmodified); that mirror was removed after
// review because it resurrected the deprecated key on every switch and,
// under localStorage-throwing conditions, kept writing to the mirror after
// saveSettings had already degraded to the in-memory fallback — making the
// deprecated key MORE durable than the canonical one. The two affected
// assertions (tests/i18n/LocaleProvider.test.tsx, tests/ui/shell.test.tsx)
// were updated to check `phackle.v1` instead; see
// tests/i18n/LocaleProvider.test.tsx's "does not resurrect the legacy
// phackle.settings key" test for the regression guard.

// Master spec §5.6 names this exact union for the persisted settings field:
// `settings: { reducedMotion?: boolean, theme?: 'paper'|'dark' } }`. 'paper' is
// this app's own name for its light theme (it matches the --paper token and
// the "warm-paper academia" register DESIGN.md describes) — it is a settings-
// schema name, not a CSS value. DESIGN.md R7.1 separately fixes the *DOM*
// contract: `<html data-theme="light|dark">`. domTheme() below is the one
// place these two vocabularies meet.
export type Theme = 'paper' | 'dark';

function readStoredLocale(): Locale | null {
  return loadState().settings.locale ?? null;
}

/** The language named by the address (/it, /es), if any. It wins for the visit
 * but is never saved: following a link is not choosing a language. */
function addressLocale(): Locale | null {
  return typeof window === 'undefined' ? null : localeFromPath(window.location.pathname);
}

/** After a switch on a language's own address, moves to the new language's
 * address, or a reload would undo the switch. The root stays the root. */
function syncAddress(locale: Locale): void {
  document.title = PAGES[locale].title;
  const current = addressLocale();
  if (current === null || current === locale) return;
  window.history.replaceState(window.history.state, '', PAGES[locale].path + window.location.search + window.location.hash);
}

function writeStoredLocale(locale: Locale): void {
  saveSettings({ locale });
}

// Same merge-safe pattern as locale above.
function readStoredTheme(): Theme | null {
  return loadState().settings.theme ?? null;
}

function writeStoredTheme(theme: Theme): void {
  saveSettings({ theme });
}

/** DESIGN.md R7.1: "falling back to matchMedia('(prefers-color-scheme: dark)')" —
 * the *only* time this is consulted is when there is no explicit stored choice. */
function systemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'paper';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'paper';
}

/** The one place the settings-schema name ('paper'/'dark', master spec §5.6)
 * is translated into the DOM contract DESIGN.md R7.1 fixes exactly:
 * `<html data-theme="light|dark">`. */
function domTheme(theme: Theme): 'light' | 'dark' {
  return theme === 'dark' ? 'dark' : 'light';
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** null while the locale's content bundle is still loading (dynamic import in flight). */
  content: LocaleContent | null;
  /** The language bundle could not be downloaded and nothing else is loaded. */
  loadFailed: boolean;
  /** Shorthand for content?.copy; null while loading. */
  copy: Record<CopyKey, string> | null;
  t: (key: CopyKey, params?: Record<string, string | number>) => string;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  // T33: `navigator.language` is still HANDED to detectLocale and still
  // ignored by it — the browser can no longer choose the game's language (see
  // that function's own doc comment). The argument stays wired up on purpose:
  // it keeps "any navigator language still resolves to English" a live,
  // testable assertion rather than a fact about a call that no longer exists.
  const [locale, setLocaleState] = useState<Locale>(() =>
    addressLocale() ?? detectLocale(typeof navigator === 'undefined' ? undefined : navigator.language, readStoredLocale())
  );
  // Keyed by the locale it was fetched for, so a switch is detectable without
  // ever setState-ing synchronously inside the effect body below (only the
  // async .then() callback sets state, which is the pattern react-hooks/
  // set-state-in-effect wants): while `loaded.locale !== locale`, the fetch
  // for the current locale is still in flight, and `content` below derives to null.
  const [loaded, setLoaded] = useState<{ locale: Locale; content: LocaleContent } | null>(null);
  const content = loaded?.locale === locale ? loaded.content : null;
  const [loadFailed, setLoadFailed] = useState(false);
  const loadedRef = useRef<Locale | null>(null);
  // The saved choice as of the last language that loaded, for undoing a switch.
  const savedRef = useRef<Locale | null>(null);
  useEffect(() => {
    loadedRef.current = loaded?.locale ?? null;
  }, [loaded]);

  // Load (or reload, on a locale switch) the active locale's content bundle.
  useEffect(() => {
    let cancelled = false;
    getContent(locale).then(
      (loadedContent) => {
        if (cancelled) return;
        savedRef.current = readStoredLocale();
        syncAddress(locale);
        setLoaded({ locale, content: loadedContent });
      },
      () => {
        if (cancelled) return;
        // A failed SWITCH falls back to the language already on screen; a
        // failed first load has nothing to fall back to, and says so.
        const previous = loadedRef.current;
        if (previous) {
          // Nothing saved means English, so saving English changes nothing.
          writeStoredLocale(savedRef.current ?? 'en');
          setLocaleState(previous);
        } else setLoadFailed(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [locale]);

  // Keep <html lang> in sync (delta spec i18n §2; a11y requirement).
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme() ?? systemTheme());

  // DESIGN.md R7.1: "written at boot ... CSS never guesses." A layout effect
  // (not a plain effect) commits the attribute before the browser paints, so
  // an explicit dark preference doesn't flash paper-light first.
  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', domTheme(theme));
    }
  }, [theme]);

  const setLocale = (next: Locale) => {
    writeStoredLocale(next);
    // Already on screen, so nothing will load to record it.
    if (next === loadedRef.current) savedRef.current = next;
    setLocaleState(next);
  };

  const setTheme = (next: Theme) => {
    writeStoredTheme(next);
    setThemeState(next);
  };

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      content,
      loadFailed,
      copy: content?.copy ?? null,
      t: (key, params) => (content ? translate(content.copy, key, params) : key),
      theme,
      setTheme,
    }),
    [locale, content, loadFailed, theme]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

// The brief's file contract co-locates the provider and its hook in one
// module; this is the standard context+hook pairing, not an accidental mixed
// export, so the Fast Refresh boundary warning is suppressed for just this line.
// eslint-disable-next-line react-refresh/only-export-components
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used within a LocaleProvider');
  return ctx;
}
