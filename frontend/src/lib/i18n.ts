/**
 * The words of the resident app in English, Hindi and Marathi.
 *
 * The English sentence is the key, so a page reads normally in the code and a
 * missing translation falls back to English instead of showing a code.
 */
export type Language = 'en' | 'hi' | 'mr';

export const LANGUAGES: [Language, string][] = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी']];

const KEY = 'urbanpulse.language';
const loaded: Partial<Record<Language, Record<string, string>>> = { en: {} };
let active: Language = 'en';

export function savedLanguage(): Language {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'hi' || value === 'mr' ? value : 'en';
  } catch {
    return 'en';
  }
}

/** Saves the choice; the app layout listens and draws itself again. */
export function chooseLanguage(language: Language): void {
  try {
    localStorage.setItem(KEY, language);
  } catch { /* the choice then lasts until the page closes */ }
  window.dispatchEvent(new CustomEvent('language', { detail: language }));
}

export const isLoaded = (language: Language): boolean => language in loaded;

export async function loadLanguage(language: Language): Promise<void> {
  if (language === 'hi') loaded.hi = (await import('../words/hi')).default;
  if (language === 'mr') loaded.mr = (await import('../words/mr')).default;
}

export function activateLanguage(language: Language): void {
  active = language;
}

/** `t('{n} open near you', { n: 9 })` */
export function t(text: string, values?: Record<string, string | number>): string {
  const words = loaded[active]?.[text] ?? text;
  return values ? words.replace(/\{(\w+)\}/g, (all, name) => String(values[name] ?? all)) : words;
}

/** For dates and numbers. */
export const locale = (): string | undefined => (active === 'en' ? undefined : `${active}-IN-u-nu-latn`);
