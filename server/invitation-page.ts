import type { ApiRequest, ApiResponse } from './http.js';

type PageSources = {
  loadHtml: (req: ApiRequest) => Promise<string>;
  loadConfig: () => Promise<unknown>;
};

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
}

function pageOrigin(req: ApiRequest) {
  const host = typeof req.headers.host === 'string' ? req.headers.host : '';
  if (!/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host)) return 'https://hanif-afi.my.id';
  const local = /^(localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host);
  return (local ? 'http://' : 'https://') + host;
}

function previewDate(value: unknown, language: unknown) {
  if (typeof value !== 'string') return '';
  const calendarDate = value.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0];
  if (!calendarDate) return '';
  // Use the wedding's calendar date without shifting it to the server's timezone.
  const date = new Date(calendarDate + 'T12:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== calendarDate) return '';
  const english = language === 'en';
  const parts = new Intl.DateTimeFormat(english ? 'en-US' : 'id-ID', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  const day = Number(part('day'));
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : (['', 'st', 'nd', 'rd'][day % 10] || 'th');
  return english
    ? `${part('weekday')}, ${part('month')} ${day}${suffix}, ${part('year')}`
    : `${part('weekday')}, ${day} ${part('month')} ${part('year')}`;
}

export function createInvitationPage({ loadHtml, loadConfig }: PageSources) {
  return async (req: ApiRequest, res: ApiResponse) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      res.status(405).end();
      return;
    }

    const html = await loadHtml(req);
    let title = 'Wedding Invitation';
    let description = '';
    try {
      const config = await loadConfig();
      if (config && typeof config === 'object') {
        const { groomName, brideName, dateISO, lang } = config as Record<string, unknown>;
        description = previewDate(dateISO, lang);
        if (typeof groomName === 'string' && groomName.trim() && typeof brideName === 'string' && brideName.trim()) {
          title += ' ' + groomName.trim() + ' & ' + brideName.trim();
        }
      }
    } catch {
      // A metadata lookup must not prevent guests from opening the invitation.
      console.warn('Invitation preview names unavailable; serving generic title.');
    }
    const escapedTitle = escapeHtml(title);
    const imageUrl = escapeHtml(pageOrigin(req) + '/share-logo-small-v2.png');
    const shareMetadata = [
      ...(description ? [
        '<meta name="description" content="' + escapeHtml(description) + '" />',
        '<meta property="og:description" content="' + escapeHtml(description) + '" />',
        '<meta name="twitter:description" content="' + escapeHtml(description) + '" />'
      ] : []),
      '<meta property="og:image" content="' + imageUrl + '" />',
      '<meta property="og:image:type" content="image/png" />',
      '<meta property="og:image:width" content="256" />',
      '<meta property="og:image:height" content="256" />',
      '<meta property="og:image:alt" content="Wedding monogram" />',
      '<meta name="twitter:card" content="summary" />',
      '<meta name="twitter:title" content="' + escapedTitle + '" />',
      '<meta name="twitter:image" content="' + imageUrl + '" />'
    ].join('\n    ');
    const page = html
      .replace(/<title>[^<]*<\/title>/, () => '<title>' + escapedTitle + '</title>')
      .replace(/<meta property="og:title" content="[^"]*"\s*\/>/, () => '<meta property="og:title" content="' + escapedTitle + '" />')
      .replace('</head>', () => '    ' + shareMetadata + '\n  </head>');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).end(req.method === 'HEAD' ? undefined : page);
  };
}
