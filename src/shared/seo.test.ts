// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import catalog from '../content/soundtrack/catalog.json';

const read = (file: string): string => readFileSync(file, 'utf8');
const PAGES = [
  { file: 'public/about/index.html', lang: 'en', url: 'https://hypercycling.app/about/' },
  {
    file: 'public/o-aplikacji/index.html',
    lang: 'pl',
    url: 'https://hypercycling.app/o-aplikacji/',
  },
];

const parse = (file: string): Document => new DOMParser().parseFromString(read(file), 'text/html');
const jsonLd = (doc: Document): Record<string, unknown> =>
  JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent) as Record<
    string,
    unknown
  >;
const text = (el: Element | null | undefined): string =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('pages for search engines', () => {
  it.each(PAGES)('$file: language, canonical address and sitemap entry', ({ file, lang, url }) => {
    const doc = parse(file);
    expect(doc.documentElement.lang).toBe(lang);
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(url);
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBeTruthy();
    expect(read('public/sitemap.xml')).toContain(`<loc>${url}</loc>`);
    // The CSP of the local server allows no inline code or styles.
    const inline = 'style, [style], script:not([type="application/ld+json"])';
    expect(doc.querySelectorAll(inline)).toHaveLength(0);
  });

  it.each(PAGES)('$file: the FAQ data says exactly what the page shows', ({ file }) => {
    const doc = parse(file);
    const shown = [...doc.querySelectorAll('h3')].map((q) => [text(q), text(q.nextElementSibling)]);
    const data = jsonLd(doc).mainEntity as { name: string; acceptedAnswer: { text: string } }[];
    expect(shown.length).toBeGreaterThan(0);
    expect(data.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(shown);
  });

  it.each(PAGES)('$file: the catalogue size is the real one', ({ file }) => {
    expect(read(file)).toContain(` ${catalog.tracks.length} `);
  });

  it('the app page names itself the same way everywhere', () => {
    const doc = parse('index.html');
    const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content');
    expect(meta('meta[property="og:title"]')).toBe(doc.title);
    const description = meta('meta[name="description"]');
    expect(meta('meta[property="og:description"]')).toBe(description);
    expect(jsonLd(doc).description).toBe(description);
    expect(read('public/robots.txt')).toContain('Sitemap: https://hypercycling.app/sitemap.xml');
  });
});

// Owner decision: the bike is an "indoor bike" / "rower stacjonarny", the sport "indoor cycling".
describe('wording', () => {
  const dirs = ['src/client/i18n', 'src/content/workouts', 'public/about', 'public/o-aplikacji'];
  const files = [
    'index.html',
    'README.md',
    'README.pl.md',
    'public/manifest.webmanifest',
    ...dirs.flatMap((dir) => readdirSync(dir).map((name) => `${dir}/${name}`)),
  ];

  it('no user-facing text uses the other names', () => {
    // Ids and file names of built-in workouts keep the old words: saved data points at them.
    const text = (file: string) => read(file).replace(/"(id|file)": "[^"]*"/g, '');
    const found = files.filter((file) => /spinning|spinningow|\bspin[ -]?bike/i.test(text(file)));
    expect(found).toEqual([]);
  });
});
