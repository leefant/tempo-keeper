import { en, type MessageKey } from './locales/en';
import { ru } from './locales/ru';

export type { MessageKey };

/**
 * UI languages. chrome.i18n always follows the browser language and cannot be switched
 * by the user, so the UI uses these dictionaries and a `language` setting instead.
 * To add a language: create locales/xx.ts and add one entry here.
 */
export const LANGUAGES = [
  { code: 'en', name: 'English', messages: en },
  { code: 'ru', name: 'Русский', messages: ru },
] as const satisfies readonly { code: string; name: string; messages: Record<MessageKey, string> }[];

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function isLanguageCode(code: unknown): code is LanguageCode {
  return LANGUAGES.some((l) => l.code === code);
}

export function t(key: MessageKey, lang: string): string {
  const dict = LANGUAGES.find((l) => l.code === lang)?.messages ?? en;
  return dict[key] ?? en[key] ?? key;
}
