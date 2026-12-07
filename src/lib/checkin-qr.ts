import { decodeInviteRef, encodeInviteRef } from '../../shared/invite-ref.mjs';

/**
 * Build a reception check-in URL using the opaque 6-character invitation reference
 * rather than exposing a guessable guest slug.
 */
export function checkInQrUrl(origin: string, inviteToken: string, fallbackId = ''): string {
  const ref = encodeInviteRef(inviteToken);
  const code = ref ? `ref:${ref}` : fallbackId.trim();
  if (!code) return '';
  return `${origin}/checkin?g=${encodeURIComponent(code)}`;
}

function validRefCode(rawRef: string): string {
  const normalized = rawRef.trim().toUpperCase();
  return decodeInviteRef(normalized) ? 'ref:' + normalized : '';
}

/**
 * Parse a QR payload or `/checkin?g=` query parameter into a normalized server guest code.
 * Handles direct `ref:XXXXXX` tokens before `new URL()` so `ref:` is never treated as a URL scheme.
 */
export function codeFromQr(rawValue: string, origin = 'https://hanif-afi.my.id'): string {
  const raw = rawValue.trim();
  if (!raw) return '';
  if (/^ref:/i.test(raw)) {
    return validRefCode(raw.slice(4));
  }
  try {
    const url = new URL(raw, origin);
    if (url.searchParams.has('ref')) {
      const refs = url.searchParams.getAll('ref');
      return refs.length === 1 ? validRefCode(refs[0]) : '';
    }
    const queryCode = (url.searchParams.get('g') || url.searchParams.get('to') || '').trim();
    if (queryCode) {
      if (/^ref:/i.test(queryCode)) return validRefCode(queryCode.slice(4));
      return /^[a-z0-9]+(?:-[a-z0-9]+)*(?:-\d{8})?$/i.test(queryCode) ? queryCode.toLowerCase() : '';
    }
    return /^[a-z0-9]+(?:-[a-z0-9]+)*(?:-\d{8})?$/i.test(raw) ? raw.toLowerCase() : '';
  } catch {
    return /^[a-z0-9]+(?:-[a-z0-9]+)*(?:-\d{8})?$/i.test(raw) ? raw.toLowerCase() : '';
  }
}
