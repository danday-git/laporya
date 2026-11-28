import { useSyncExternalStore } from 'react';
import { getReportLocale } from './report-locale.js';
import { english } from './translations.js';
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const templates = Object.entries(english).filter(([key]) => /\{\d+\}/.test(key)).map(([key, value]) => ({
  expression: new RegExp(`^${key.split(/\{\d+\}/).map(escape).join('(.*?)')}$`), value,
}));
const indonesian = Object.fromEntries(Object.entries(english).map(([id, en]) => [en, id]));

export function tr<T>(value: T, ...values: unknown[]): T {
  if (typeof value !== 'string') return value;
  const key = value.trim();
  if (!key) return value;
  let translated = getReportLocale() === 'en-US' ? english[key] : indonesian[key];
  if (!translated && getReportLocale() === 'en-US') {
    for (const template of templates) {
      const match = template.expression.exec(key);
      if (match) { translated = template.value.replace(/\{(\d+)\}/g, (_all, index) => match[Number(index) + 1]); break; }
    }
  }
  const result = `${value.match(/^\s*/)?.[0] ?? ''}${translated ?? key}${value.match(/\s*$/)?.[0] ?? ''}`;
  return result.replace(/\{(\d+)\}/g, (all, index) => Number(index) < values.length ? String(values[Number(index)]) : all) as T;
}
const subscribe = (changed: () => void) => {
  window.addEventListener('lapor-report-locale-changed', changed);
  return () => window.removeEventListener('lapor-report-locale-changed', changed);
};
export const useLanguage = () => useSyncExternalStore(subscribe, getReportLocale, () => 'id-ID' as const);
