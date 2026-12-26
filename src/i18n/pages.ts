// The three addresses search engines may list, one per language, and what each
// says about itself. The build (scripts/languagePages.ts) turns this table into
// the served HTML and the sitemap; the app reads it to know which address it is
// on. English lives at the root.
import type { Locale } from '../engine/types';

export const ORIGIN = 'https://phackle.carlosrodriguezpardo.es';

export const PAGES: Record<Locale, { path: string; title: string; description: string }> = {
  en: {
    path: '/',
    title: 'P-hackle — the daily p-hacking game',
    description:
      'A daily game about how easily data analysis finds what it wants: fork your way to p < 0.05, then face what it cost.',
  },
  it: {
    path: '/it',
    title: 'P-hackle — il gioco quotidiano del p-hacking',
    description:
      "Un gioco quotidiano su quanto sia facile far dire ai dati quello che si vuole: di bivio in bivio fino a p < 0.05, e poi il conto da pagare.",
  },
  es: {
    path: '/es',
    title: 'P-hackle — el juego diario del p-hacking',
    description:
      'Un juego diario sobre lo fácil que es hacer que los datos digan lo que uno quiere: de bifurcación en bifurcación hasta p < 0.05, y luego a pagar la cuenta.',
  },
};

/** The language an address asks for, or null when it asks for none. The root is
 * null, not English: there the player's saved choice decides, as it always has. */
export function localeFromPath(pathname: string): Locale | null {
  const match = /^\/(it|es)(?:\/|\.html)?$/.exec(pathname);
  return match ? (match[1] as Locale) : null;
}
