import { DEFAULT_CONFIG, mergeConfig } from '../config/invitation.ts';
import { MUSIC_TRACKS } from '../config/music.ts';
import type { WeddingConfig } from '../types';

/**
 * Soft Reset: restores the Studio draft back to the latest published configuration
 * without wiping real wedding data to placeholder defaults.
 */
export function softResetConfig(publishedJson: string): WeddingConfig {
  try {
    const parsed = JSON.parse(publishedJson) as Partial<WeddingConfig>;
    return mergeConfig(parsed);
  } catch {
    return mergeConfig(DEFAULT_CONFIG);
  }
}

/**
 * Hard Reset: restores everything to the initial factory template configuration.
 */
export function hardResetConfig(): WeddingConfig {
  return mergeConfig({ ...DEFAULT_CONFIG, assets: {}, deletedBuiltinTracks: [] });
}

export function visibleBuiltinTracks(cfg: Pick<WeddingConfig, 'deletedBuiltinTracks'>) {
  const deleted = new Set(cfg.deletedBuiltinTracks || []);
  return MUSIC_TRACKS.filter(track => track.value !== '' && !deleted.has(track.value));
}

export function removeBuiltinTrack(cfg: WeddingConfig, url: string): WeddingConfig {
  if (!url) return cfg;
  const deleted = Array.from(new Set([...(cfg.deletedBuiltinTracks || []), url]));
  const wasActive = cfg.musicUrl === url;
  return {
    ...cfg,
    deletedBuiltinTracks: deleted,
    musicUrl: wasActive ? '' : cfg.musicUrl,
    musicTitle: wasActive ? '' : cfg.musicTitle
  };
}
