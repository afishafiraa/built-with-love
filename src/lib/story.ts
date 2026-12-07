import type { Lang, WeddingConfig } from '../types';

export type StoryChapter = {
  n: number;
  year: string;
  title: string;
  body: string;
};

/**
 * Resolve up to 4 love-story chapters without injecting placeholder English text
 * or reviving chapters that the couple intentionally left blank.
 */
export function resolveStoryChapters(cfg: Partial<WeddingConfig>, lang: Lang): StoryChapter[] {
  const c = cfg as Record<string, string | undefined>;
  return [1, 2, 3, 4]
    .map(n => {
      const year = (c['story' + n + 'Year'] || '').trim();
      const titleId = (c['story' + n + 'Title'] || '').trim();
      const bodyId = (c['story' + n + 'Body'] || '').trim();
      const titleEn = (c['story' + n + 'TitleEn'] || '').trim();
      const bodyEn = (c['story' + n + 'BodyEn'] || '').trim();
      return {
        n,
        year,
        title: lang === 'en' ? titleEn || titleId : titleId || titleEn,
        body: lang === 'en' ? bodyEn || bodyId : bodyId || bodyEn
      };
    })
    .filter(ch => ch.title || ch.body);
}
