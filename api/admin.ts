import { callBackend, sendBackendError } from '../server/data.js';
import { readSession, validCsrf } from '../server/auth.js';
import { clientIp, rateLimit, readJson, rejectRateLimit, requireSameOrigin, send, type ApiRequest, type ApiResponse } from '../server/http.js';
import { actionName, guestCode, guestId, optionalText, text } from '../server/validation.js';

const ACTIONS = new Set([
  'listGuests', 'getGuestById', 'searchGuestsForCheckIn', 'uploadImage', 'createAudioUpload', 'listAudioTracks', 'deleteAudioTrack', 'upsertGuest', 'deleteGuest',
  'markGuestWaSent', 'checkIn', 'undoCheckIn', 'listWishes', 'moderateWish', 'deleteWish', 'getConfig', 'saveConfig', 'listConfigVersions', 'restoreConfigVersion', 'dashboardData'
]);

const USHER_ACTIONS = new Set(['getGuestById', 'searchGuestsForCheckIn', 'checkIn', 'undoCheckIn']);

// dashboardData performs three parallel database reads.
export const maxDuration = 30;

function payloadFor(action: string, body: Record<string, unknown>) {
  if (action === 'listGuests' || action === 'getConfig' || action === 'listConfigVersions' || action === 'dashboardData' || action === 'listAudioTracks') return {};
  if (action === 'deleteAudioTrack') {
    const path = text(body.path, 'audio path', 200);
    if (path.includes('..') || !/^(?:\d{4}\/)?[a-zA-Z0-9._-]+\.(mp3|m4a|mp4|wav|ogg|aac)$/i.test(path)) {
      throw new Error('invalid audio path');
    }
    return { path };
  }
  if (action === 'restoreConfigVersion') {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('invalid version id');
    return { id };
  }
  if (action === 'listWishes') return { all: true };
  if (action === 'getGuestById' || action === 'checkIn' || action === 'undoCheckIn') return { guestId: guestCode(body.guestId) };
  if (action === 'searchGuestsForCheckIn') return { query: optionalText(body.query, 80) };
  if (action === 'deleteGuest') return { id: guestId(body.id) };
  if (action === 'deleteWish') return { id: text(body.id, 'wish id', 100) };
  if (action === 'markGuestWaSent') return { id: guestId(body.id), sent: body.sent !== false };
  if (action === 'moderateWish') {
    if (body.status !== 'approved' && body.status !== 'hidden') throw new Error('invalid wish status');
    return { id: text(body.id, 'wish id', 100), status: body.status };
  }
  if (action === 'upsertGuest') {
    const source = body.guest;
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('guest required');
    const raw = source as Record<string, unknown>;
    const guest: Record<string, unknown> = { id: guestId(raw.id), name: text(raw.name, 'guest name', 80) };
    if (raw.phone !== undefined) guest.phone = optionalText(raw.phone, 30);
    if (raw.category !== undefined) guest.category = optionalText(raw.category, 50);
    if (raw.showWeddingGift !== undefined) {
      if (typeof raw.showWeddingGift !== 'boolean') throw new Error('invalid wedding gift visibility');
      guest.showWeddingGift = raw.showWeddingGift;
    }
    if (raw.invited !== undefined) {
      const invited = Number(raw.invited);
      if (!Number.isInteger(invited) || invited < 1 || invited > 2) throw new Error('invalid invited count');
      guest.invited = invited;
    }
    return { guest };
  }
  if (action === 'saveConfig') {
    if (!body.config || typeof body.config !== 'object' || Array.isArray(body.config)) throw new Error('config required');
    if (JSON.stringify(body.config).length > 49_000) throw new Error('config too large');
    return { config: body.config, note: optionalText(body.note, 120) };
  }
  if (action === 'uploadImage') {
    const mime = optionalText(body.mime, 60).toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) throw new Error('invalid image type');
    if (typeof body.data !== 'string' || !body.data || body.data.length > 4_000_000 || !/^[a-zA-Z0-9+/]+=*$/.test(body.data)) {
      throw new Error('invalid image data');
    }
    const data = body.data;
    return { mime, data, name: optionalText(body.name, 80) || 'gambar' };
  }
  if (action === 'createAudioUpload') {
    const mime = optionalText(body.mime, 60).toLowerCase();
    if (!/^(audio\/(mpeg|mp4|x-m4a|wav|x-wav|ogg|aac)|video\/mp4)$/.test(mime)) throw new Error('invalid audio type');
    const size = Number(body.size);
    if (!Number.isInteger(size) || size < 1 || size > 10 * 1024 * 1024) throw new Error('audio too large');
    return { mime, size, name: optionalText(body.name, 120) || 'musik' };
  }
  throw new Error('unknown action');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed.' });
  }
  if (!requireSameOrigin(req)) return send(res, 403, { error: 'Request origin ditolak.' });
  const session = readSession(req);
  if (!session) return send(res, 401, { error: 'Sesi admin berakhir. Silakan masuk lagi.' });
  if (!validCsrf(req, session)) return send(res, 403, { error: 'Token CSRF tidak valid.' });

  const limited = rateLimit(`admin:${clientIp(req)}`, 180, 60_000);
  if (!limited.allowed) return rejectRateLimit(res, limited.retryAfter);

  let body: Record<string, unknown>;
  try { body = readJson(req, 4_200_000); }
  catch (error) { return send(res, error instanceof Error && error.message === 'payload_too_large' ? 413 : 400, { error: 'Request tidak valid.' }); }
  const action = actionName(body.action);
  if (!ACTIONS.has(action)) return send(res, 400, { error: 'Action tidak diizinkan.' });
  if (session.role === 'usher' && !USHER_ACTIONS.has(action)) {
    return send(res, 403, { error: 'Akses ditolak. Sesi petugas hanya diizinkan untuk Check-in.' });
  }

  try {
    const data = await callBackend(action, payloadFor(action, body));
    return send(res, 200, { data });
  } catch (error) {
    if (error instanceof Error && /invalid|required|unknown|too large/.test(error.message)) {
      return send(res, 400, { error: error.message });
    }
    return sendBackendError(res, error);
  }
}
