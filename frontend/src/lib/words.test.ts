import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import hi from '../words/hi';
import mr from '../words/mr';
import { activateLanguage, loadLanguage, t } from './i18n';
import { dueWords, lateWords } from './time';

const files = import.meta.glob('../**/*.{ts,tsx}', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const slots = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

describe('Hindi and Marathi', () => {
  it('has the same sentences in both', () => {
    expect(Object.keys(mr).sort()).toEqual(Object.keys(hi).sort());
  });

  it.each([['Hindi', hi], ['Marathi', mr]])('keeps every number and name in %s', (_, words) => {
    for (const [english, translated] of Object.entries(words)) expect(slots(translated), english).toBe(slots(english));
  });

  it('covers every sentence a page asks for', () => {
    const missing = Object.entries(files).filter(([path]) => !path.endsWith('.test.ts')).flatMap(([, code]) =>
      [...code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\'/g, "'")).filter(text => !(text in hi)));
    // the sample call in the comment of i18n.ts is covered too
    expect(missing).toEqual([]);
  });
});

describe('words for time', () => {
  beforeAll(() => loadLanguage('hi'));
  afterEach(() => activateLanguage('en'));
  const now = new Date(2026, 0, 10, 12, 0);

  it('says when a report is due', () => {
    expect(dueWords(new Date(2026, 0, 10, 20, 40).toISOString(), now)).toMatch(/^Due tonight by /);
    expect(dueWords(new Date(2026, 0, 10, 15, 0).toISOString(), now)).toMatch(/^Due today by /);
    expect(dueWords(new Date(2026, 0, 11, 1, 0).toISOString(), now)).toMatch(/^Due tomorrow by /);
  });

  it('says how late a report is', () => {
    expect(lateWords(new Date(2026, 0, 10, 11, 0).toISOString(), now)).toBe('1 hour late');
    expect(lateWords(new Date(2026, 0, 7, 12, 0).toISOString(), now)).toBe('3 days late');
    activateLanguage('hi');
    expect(lateWords(new Date(2026, 0, 7, 12, 0).toISOString(), now)).toBe('3 दिन की देरी');
  });

  it('falls back to English for a sentence without a translation', () => {
    activateLanguage('hi');
    expect(t('Not translated {n}', { n: 2 })).toBe('Not translated 2');
  });
});
