import { de } from './lang/de';
import { en } from './lang/en';

// Sprachen. Alle Texte, die man im Spiel sieht, stehen in src/game/lang/<sprache>.ts.
// Englisch ist die Standardsprache und die „Vorlage“: Jeder Text braucht dort einen Eintrag.
// Neue Sprache = neue Datei in lang/ (Kopie von en.ts übersetzen) + Eintrag in LANGUAGES.
//
// Platzhalter in geschweiften Klammern werden ersetzt, z. B. t('hud.wave', { n: 3 })
// macht aus „Wave {n}“ → „Wave 3“.

export type Dictionary = Record<string, string>;

export const LANGUAGES = {
  en: { name: 'English', dict: en as Dictionary },
  de: { name: 'Deutsch', dict: de as Dictionary },
} as const;

export type Lang = keyof typeof LANGUAGES;
export const DEFAULT_LANG: Lang = 'en';
export const LANG_STORAGE_KEY = 'lagerfeuer-helden-sprache';

let current: Lang = DEFAULT_LANG;

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && value in LANGUAGES;
}

/** Text in der aktuellen Sprache. Fehlt er dort, wird Englisch genommen, sonst der Schlüssel selbst. */
export function t(key: string, params: Record<string, string | number> = {}): string {
  const raw = LANGUAGES[current].dict[key] ?? LANGUAGES.en.dict[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** Prozent-Text, z. B. 0.25 → „25 %“ (Deutsch) bzw. „25%“ (Englisch). */
export function pct(value: number): string {
  const n = Math.round(value * 100);
  return current === 'de' ? `${n} %` : `${n}%`;
}
