/* Same-origin API client. Supabase credentials never enter the browser bundle:
   Vercel Functions validate requests and enforce public/admin capabilities before
   accessing the production database with a server-only secret. */
import type { Guest, WeddingConfig, Wish } from '../types';

type PublicBootstrap = {
  config: Partial<WeddingConfig> | null;
  guest: { id: string; name: string; invited?: number; rsvp?: 'yes' | 'no' | null; guests?: number; showWeddingGift?: boolean } | null;
};

export type CheckInGuest = {
  id: string;
  ref?: string;
  name: string;
  category?: string;
  invited?: number;
  rsvp?: 'yes' | 'no' | '';
  guests?: number;
  checkedInAt?: string;
};

export type CheckInResult = boolean | { ok: boolean; alreadyCheckedIn: boolean; checkedInAt: string } | null;

export type UploadedAudioTrack = {
  path: string;
  title: string;
  url: string;
  size: number;
  createdAt: string;
};

export type ConfigVersion = { id: number; config: Partial<WeddingConfig>; note: string; createdAt: string };

/** Explicit demo mode is useful for visual-only Vite development without APIs. */
export const backendReady = import.meta.env.VITE_DEMO_MODE !== 'true';

const ADMIN_ACTIONS = new Set([
  'listGuests', 'getGuestById', 'searchGuestsForCheckIn', 'uploadImage', 'createAudioUpload', 'listAudioTracks', 'deleteAudioTrack', 'upsertGuest', 'deleteGuest',
  'markGuestWaSent', 'checkIn', 'undoCheckIn', 'moderateWish', 'deleteWish', 'getConfig', 'saveConfig', 'listConfigVersions', 'restoreConfigVersion', 'dashboardData'
]);

const ATTEMPTS: Record<string, number> = { bootstrap: 1, dashboardData: 1, rsvp: 5, addWish: 1, track: 1 };
const DEFAULT_ATTEMPTS = 1;
const bootstrapRequests = new Map<string, Promise<PublicBootstrap>>();

function cookie(name: string) {
  try {
    const prefix = `${name}=`;
    const part = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(prefix));
    return part ? decodeURIComponent(part.slice(prefix.length)) : '';
  } catch { return ''; }
}

async function call<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!backendReady) throw new Error('Backend dinonaktifkan oleh VITE_DEMO_MODE');
  const admin = ADMIN_ACTIONS.has(action) || (action === 'listWishes' && payload.all === true);
  const tries = ATTEMPTS[action] ?? DEFAULT_ATTEMPTS;
  let last = 'server tidak menjawab';

  for (let attempt = 1; attempt <= tries; attempt += 1) {
    if (attempt > 1) await new Promise(resolve => setTimeout(resolve, Math.min(3000, 500 * 2 ** (attempt - 2))));
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (admin) headers['X-CSRF-Token'] = cookie('wedding_csrf');
      const response = await fetch(admin ? '/api/admin' : '/api/public', {
        method: 'POST', credentials: 'same-origin', headers,
        body: JSON.stringify({ action, ...payload })
      });
      const json = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (response.status === 401) {
        window.dispatchEvent(new Event('wedding-auth-required'));
        throw new Error('Sesi admin berakhir. Silakan masuk lagi.');
      }
      if (response.status === 429) throw new Error('rate_limit_reached');
      if (!response.ok || json.error) throw new Error(String(json.error || `server ${response.status}`));
      if (!Object.prototype.hasOwnProperty.call(json, 'data')) throw new Error('Respons server tidak valid');
      return json.data as T;
    } catch (error) {
      last = error instanceof Error ? error.message : 'jaringan terputus';
      if (/ditolak|tidak valid|invalid|required|salah|berakhir|terlalu banyak|rate_limit_reached|wish_limit_reached/i.test(last)) break;
    }
  }
  throw new Error(last);
}

const str = (value: unknown) => value === null || value === undefined ? '' : String(value);

function toGuest(raw: Record<string, unknown>): Guest {
  const rsvp = str(raw.rsvp);
  return {
    id: str(raw.id), inviteToken: str(raw.inviteToken), name: str(raw.name),
    category: str(raw.category), phone: str(raw.phone), invited: Number(raw.invited) || 0,
    showWeddingGift: raw.showWeddingGift !== false,
    opened: str(raw.opened), rsvp: rsvp === 'yes' || rsvp === 'no' ? rsvp : '',
    guests: Number(raw.guests) || 0, checkedInAt: str(raw.checkedInAt), waSentAt: str(raw.waSentAt)
  };
}

function toWish(raw: Record<string, unknown>): Wish {
  return {
    id: str(raw.id), name: str(raw.name), text: str(raw.text), createdAt: str(raw.createdAt),
    status: str(raw.status) === 'hidden' ? 'hidden' : 'approved'
  };
}

export const api = {
  bootstrap: (inviteKey: string) => {
    if (!bootstrapRequests.has(inviteKey)) {
      bootstrapRequests.set(inviteKey, call<PublicBootstrap>('bootstrap', { inviteKey })
        .catch(error => { bootstrapRequests.delete(inviteKey); throw error; }));
    }
    return bootstrapRequests.get(inviteKey)!;
  },
  refreshBootstrap: (inviteKey: string) => {
    bootstrapRequests.delete(inviteKey);
    return api.bootstrap(inviteKey);
  },
  dashboardData: async () => {
    const data = await call<{ guests: Record<string, unknown>[]; wishes: Record<string, unknown>[]; config: Partial<WeddingConfig> | null }>('dashboardData');
    return { guests: data.guests.map(toGuest), wishes: data.wishes.map(toWish), config: data.config };
  },
  listGuests: async () => (await call<Record<string, unknown>[]>('listGuests')).map(toGuest),
  getGuest: (inviteKey: string) => call<{ id: string; name: string } | null>('getGuest', { inviteKey }),
  getGuestById: (guestId: string) => call<CheckInGuest | null>('getGuestById', { guestId }),
  searchGuestsForCheckIn: (query: string) => call<CheckInGuest[]>('searchGuestsForCheckIn', { query }),
  undoCheckIn: (guestId: string) => call<{ ok: boolean; id: string }>('undoCheckIn', { guestId }),
  uploadImage: (payload: { data: string; mime: string; name: string }) => call<{ url: string }>('uploadImage', payload),
  createAudioUpload: (payload: { name: string; mime: string; size: number }) =>
    call<{ path?: string; signedUrl: string; url: string }>('createAudioUpload', payload),
  listAudioTracks: () => call<UploadedAudioTrack[]>('listAudioTracks'),
  deleteAudioTrack: (path: string) => call<boolean>('deleteAudioTrack', { path }),
  upsertGuest: (guest: Partial<Guest>) => call<{ id: string; inviteToken: string }>('upsertGuest', { guest }),
  deleteGuest: (id: string) => call<boolean>('deleteGuest', { id }),
  markGuestWaSent: (id: string, sent = true) => call<string>('markGuestWaSent', { id, sent }),
  rsvp: (payload: { inviteKey: string; name: string; rsvp: 'yes' | 'no'; guests: number }) => call<void>('rsvp', payload),
  checkIn: (guestId: string) => call<CheckInResult>('checkIn', { guestId }),
  listWishes: async (all = false, inviteKey = '') =>
    (await call<Record<string, unknown>[]>('listWishes', { all, inviteKey })).map(toWish),
  addWish: (payload: { name: string; text: string; inviteKey: string; requestId: string; website?: string }) => call<{ id: string }>('addWish', payload),
  wishStatus: (inviteKey: string) => call<{ sentCount: number; limit: number }>('wishStatus', { inviteKey }),
  moderateWish: (id: string, status: 'approved' | 'hidden') => call<void>('moderateWish', { id, status }),
  deleteWish: (id: string) => call<boolean>('deleteWish', { id }),
  getConfig: () => call<Partial<WeddingConfig> | null>('getConfig'),
  saveConfig: (config: WeddingConfig, note = '') => call<number | null>('saveConfig', { config, note }),
  listConfigVersions: () => call<ConfigVersion[]>('listConfigVersions'),
  restoreConfigVersion: (id: number) => call<Partial<WeddingConfig>>('restoreConfigVersion', { id }),
  track: (payload: { inviteKey: string; event: string }) =>
    backendReady && payload.inviteKey ? call<void>('track', payload).catch(() => {}) : Promise.resolve()
};
