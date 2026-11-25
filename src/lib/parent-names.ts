import type { Lang } from '../types';

export function formatParentNames(value: string, lang: Lang): string {
  if (lang !== 'en') return value;
  return value
    .replace(/\bBapak\b/gi, 'Mr.')
    .replace(/\bIbu\b/gi, 'Mrs.')
    .replace(/\bdan(?=\s+(?:Mr\.|Mrs\.))/gi, 'and');
}
