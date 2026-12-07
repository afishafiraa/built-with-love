/** Extract YouTube video ID from youtube.com, music.youtube.com, or youtu.be URLs. */
export function parseYoutubeId(url: string): string | null {
  if (!url) return null;
  const match = String(url).trim().match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{6,})/);
  return match ? match[1] : null;
}

/**
 * Build privacy-enhanced YouTube embed URL with origin parameter so YouTube IFrame API
 * and embed domain verification succeed without Error 153.
 */
export function youtubeEmbedUrl(url: string, origin = ''): string {
  const id = parseYoutubeId(url);
  if (!id) return '';
  const cleanOrigin = origin.trim().replace(/\/+$/, '');
  return (
    'https://www.youtube-nocookie.com/embed/' + id
    + '?loop=1&playlist=' + id
    + '&controls=0&modestbranding=1&playsinline=1&enablejsapi=1'
    + (cleanOrigin ? '&origin=' + encodeURIComponent(cleanOrigin) : '')
  );
}
