// Build step: from the finished index.html, writes one page per other language,
// the 404 page and the sitemap. All of them come from src/i18n/pages.ts, so an
// address cannot be listed without being built.
import type { Plugin } from 'vite';
import { ORIGIN, PAGES } from '../src/i18n/pages';
import type { Locale } from '../src/engine/types';

const url = (locale: Locale) => ORIGIN + PAGES[locale].path;
const LOCALES = Object.keys(PAGES) as Locale[];

/** Replaces exactly one match, or stops the build: a head that quietly kept its
 * English tags is the failure this step exists to prevent. */
function replaceOnce(html: string, pattern: RegExp, text: string): string {
  const count = html.match(new RegExp(pattern.source, 'g'))?.length ?? 0;
  if (count !== 1) throw new Error(`languagePages: expected one match for ${pattern}, found ${count}`);
  return html.replace(pattern, () => text);
}

export function languagePage(html: string, locale: Locale): string {
  const { title, description } = PAGES[locale];
  const edits: [RegExp, string][] = [
    [/<html lang="en">/, `<html lang="${locale}">`],
    [/<title>[^<]*<\/title>/, `<title>${title}</title>`],
    [/<meta\s+name="description"\s+content="[^"]*"\s*\/>/, `<meta name="description" content="${description}" />`],
    [/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${title}" />`],
    [/<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/, `<meta property="og:description" content="${description}" />`],
    [/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url(locale)}" />`],
  ];
  return edits.reduce((page, [pattern, text]) => replaceOnce(page, pattern, text), html);
}

/** The app, for someone who mistyped an address, but never a page to index. */
export function notFoundPage(html: string): string {
  const bare = html.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>/g, '');
  return replaceOnce(bare, /<link rel="canonical" href="[^"]*" \/>/, '<meta name="robots" content="noindex" />');
}

export function sitemap(): string {
  const alternates = [
    ...LOCALES.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${url(l)}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${url('en')}"/>`,
  ].join('\n');
  const entries = LOCALES.map((l) => `  <url>\n    <loc>${url(l)}</loc>\n${alternates}\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
</urlset>
`;
}

export function languagePages(): Plugin {
  return {
    name: 'phackle:language-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') return; // the worker's own build has no page
      const html = String(index.source);
      for (const locale of LOCALES) {
        if (locale !== 'en') this.emitFile({ type: 'asset', fileName: `${locale}.html`, source: languagePage(html, locale) });
      }
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPage(html) });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap() });
    },
  };
}
