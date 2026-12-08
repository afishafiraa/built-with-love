import { randomInt, randomUUID } from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { decodeInviteRef, encodeInviteRef } from '../shared/invite-ref.mjs';

type JsonRecord = Record<string, unknown>;
type DatabaseResult<T> = { data: T | null; error: { code?: string; message: string } | null };
type GuestRow = {
  id: string; invite_token: string; name: string; category: string; phone: string;
  invited: number; show_wedding_gift: boolean; opened_at: string | null; rsvp: string | null; guest_count: number;
  checked_in_at: string | null; wa_sent_at: string | null; created_at: string; updated_at: string;
};
type WishRow = {
  id: string; guest_id: string | null; name: string; text: string; created_at: string;
  status: string; request_id: string;
};
type ConfigRow = { id: number; data: JsonRecord; updated_at: string };
type ConfigVersionRow = { id: number; data: JsonRecord; note: string; created_at: string };
type EventRow = { id: number; at: string; guest_id: string | null; event: string };
type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type Database = {
  public: {
    Tables: {
      guests: Table<GuestRow>;
      wishes: Table<WishRow>;
      invitation_config: Table<ConfigRow>;
      invitation_config_versions: Table<ConfigVersionRow>;
      events: Table<EventRow>;
    };
    Views: Record<string, never>;
    Functions: {
      invitation_bootstrap: { Args: { p_invite_key: string }; Returns: JsonRecord };
      public_wishes: { Args: { p_invite_key: string; p_limit?: number }; Returns: JsonRecord[] };
      submit_rsvp: { Args: { p_invite_key: string; p_name: string; p_rsvp: string; p_guest_count: number }; Returns: boolean };
      submit_wish: { Args: { p_invite_key: string; p_name: string; p_text: string; p_request_id: string }; Returns: string };
      mark_invitation_opened: { Args: { p_invite_key: string; p_event: string }; Returns: boolean };
      check_in_guest: { Args: { p_guest_code: string }; Returns: boolean | JsonRecord };
      publish_invitation_config: { Args: { p_data: JsonRecord; p_note: string }; Returns: number };
      restore_invitation_config_version: { Args: { p_version_id: number }; Returns: JsonRecord };
    };
  };
};

let singleton: SupabaseClient<Database> | null = null;

function databaseConfigured() {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(process.env.SUPABASE_URL || '')
    && /^sb_secret_[A-Za-z0-9_-]+$/.test(process.env.SUPABASE_SECRET_KEY || '');
}

function database() {
  if (!databaseConfigured()) throw new Error('database_not_configured');
  if (!singleton) {
    singleton = createClient<Database>(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }
  return singleton;
}

function databaseError(action: string, error: { code?: string; message: string }) {
  if (error.message.includes('wish_limit_reached')) throw new Error('wish_limit_reached');
  const known = error.message.match(/invalid invitation link|invalid guest count|invalid rsvp|wish name and text required/i)?.[0];
  if (known) throw new Error(known.toLowerCase());
  console.error(JSON.stringify({ scope: 'supabase', action, code: error.code || 'unknown' }));
  throw new Error(error.code === '23505' ? 'database_conflict' : 'database_unavailable');
}

function value<T>(action: string, result: DatabaseResult<T>) {
  if (result.error) databaseError(action, result.error);
  return result.data;
}

const stringValue = (input: unknown) => input === null || input === undefined ? '' : String(input);

function guestRecord(row: JsonRecord) {
  return {
    id: stringValue(row.id),
    inviteToken: stringValue(row.invite_token),
    name: stringValue(row.name),
    category: stringValue(row.category),
    phone: stringValue(row.phone),
    invited: Number(row.invited) || 1,
    showWeddingGift: row.show_wedding_gift !== false,
    opened: stringValue(row.opened_at),
    rsvp: stringValue(row.rsvp),
    guests: Number(row.guest_count) || 0,
    checkedInAt: stringValue(row.checked_in_at),
    waSentAt: stringValue(row.wa_sent_at)
  };
}

function wishRecord(row: JsonRecord) {
  return {
    id: stringValue(row.id),
    name: stringValue(row.name),
    text: stringValue(row.text),
    createdAt: stringValue(row.created_at),
    status: stringValue(row.status) === 'hidden' ? 'hidden' : 'approved',
    requestId: stringValue(row.request_id)
  };
}

function inviteParts(inviteKey: string) {
  const match = inviteKey.match(/^(.+)-(\d{8})$/);
  return match ? { id: match[1], token: match[2] } : null;
}

async function findGuest(code: string) {
  const client = database();
  const parts = inviteParts(code);
  const query = client.from('guests').select('id,name');
  const result = parts
    ? await query.eq('id', parts.id).eq('invite_token', parts.token).maybeSingle()
    : await query.eq('id', code).maybeSingle();
  const row = value('getGuest', result as DatabaseResult<JsonRecord>);
  return row ? { id: stringValue(row.id), name: stringValue(row.name) } : null;
}

async function findGuestForCheckIn(code: string) {
  const client = database();
  const parts = inviteParts(code);
  const query = client.from('guests').select('id,name,category,invited,rsvp,guest_count,checked_in_at');
  const result = parts
    ? await query.eq('id', parts.id).eq('invite_token', parts.token).maybeSingle()
    : await query.eq('id', code).maybeSingle();
  const row = value('getGuestById', result as DatabaseResult<JsonRecord>);
  if (!row) return null;
  const rsvp = stringValue(row.rsvp);
  return {
    id: stringValue(row.id),
    name: stringValue(row.name),
    category: stringValue(row.category),
    invited: Number(row.invited) || 1,
    rsvp: rsvp === 'yes' || rsvp === 'no' ? rsvp : '',
    guests: Number(row.guest_count) || 0,
    checkedInAt: stringValue(row.checked_in_at)
  };
}

async function listGuests() {
  const result = await database().from('guests').select('*').order('created_at', { ascending: true });
  const rows = value('listGuests', result as DatabaseResult<JsonRecord[]>) || [];
  return rows.map(guestRecord);
}

async function listWishes() {
  const result = await database().from('wishes').select('*').order('created_at', { ascending: false });
  const rows = value('listWishes', result as DatabaseResult<JsonRecord[]>) || [];
  return rows.map(wishRecord);
}

async function readConfig() {
  const result = await database().from('invitation_config').select('data').eq('id', 1).maybeSingle();
  const row = value('getConfig', result as DatabaseResult<{ data: JsonRecord }>) as { data: JsonRecord } | null;
  return row?.data || null;
}

async function upsertGuest(payload: JsonRecord) {
  const guest = payload.guest as JsonRecord;
  const client = database();
  const guestId = stringValue(guest.id);
  const existingResult = await client.from('guests').select('id,invite_token').eq('id', guestId).maybeSingle();
  const existing = value('upsertGuest', existingResult as DatabaseResult<JsonRecord>);

  if (existing) {
    const changes: Partial<GuestRow> = { name: stringValue(guest.name) };
    if (guest.category !== undefined) changes.category = stringValue(guest.category);
    if (guest.phone !== undefined) changes.phone = stringValue(guest.phone);
    if (guest.invited !== undefined) changes.invited = Number(guest.invited);
    if (guest.showWeddingGift !== undefined) changes.show_wedding_gift = guest.showWeddingGift === true;
    const updateResult = await client.from('guests').update(changes).eq('id', guestId).select('id,invite_token').single();
    const updated = value('upsertGuest', updateResult as DatabaseResult<JsonRecord>);
    if (!updated) throw new Error('database_unavailable');
    return { id: stringValue(updated.id), inviteToken: stringValue(updated.invite_token) };
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const inviteToken = String(randomInt(10_000_000, 100_000_000));
    const insertResult = await client.from('guests').insert({
      id: guestId,
      invite_token: inviteToken,
      name: stringValue(guest.name),
      category: stringValue(guest.category),
      phone: stringValue(guest.phone),
      invited: Number(guest.invited) || 1,
      ...(guest.showWeddingGift !== undefined ? { show_wedding_gift: guest.showWeddingGift === true } : {})
    }).select('id,invite_token').single();
    if (!insertResult.error && insertResult.data) {
      const inserted = insertResult.data as JsonRecord;
      return { id: stringValue(inserted.id), inviteToken: stringValue(inserted.invite_token) };
    }
    if (insertResult.error?.code !== '23505') databaseError('upsertGuest', insertResult.error!);

    // Another request may have created this exact guest while this one waited.
    const concurrent = await client.from('guests').select('id,invite_token').eq('id', guestId).maybeSingle();
    if (concurrent.data) {
      const row = concurrent.data as JsonRecord;
      return { id: stringValue(row.id), inviteToken: stringValue(row.invite_token) };
    }
  }
  throw new Error('database_conflict');
}

async function uploadImage(payload: JsonRecord) {
  const mime = stringValue(payload.mime);
  const extension = ({
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif'
  } as Record<string, string>)[mime];
  if (!extension) throw new Error('invalid image type');
  const bytes = Buffer.from(stringValue(payload.data), 'base64');
  if (!bytes.length || bytes.length > 3_000_000) throw new Error('image too large');

  const path = `${new Date().getUTCFullYear()}/${randomUUID()}.${extension}`;
  const result = await database().storage.from('invitation-assets').upload(path, bytes, {
    contentType: mime,
    cacheControl: '31536000',
    upsert: false
  });
  if (result.error) databaseError('uploadImage', result.error);
  const publicUrl = database().storage.from('invitation-assets').getPublicUrl(path).data.publicUrl;
  return { url: publicUrl };
}

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const AUDIO_PATH_PATTERN = /^(?:\d{4}\/)?[a-zA-Z0-9._-]+\.(mp3|m4a|mp4|wav|ogg|aac)$/i;

function audioDisplayTitle(filename: string) {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const slugPart = withoutExt.includes('--') ? withoutExt.split('--').slice(1).join('--') : withoutExt;
  return slugPart.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Musik unggahan';
}

async function createAudioUpload(payload: JsonRecord) {
  const mime = stringValue(payload.mime);
  const extension = ({
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/aac': 'aac',
    'video/mp4': 'mp4'
  } as Record<string, string>)[mime];
  const size = Number(payload.size);
  if (!extension) throw new Error('invalid audio type');
  if (!Number.isInteger(size) || size < 1 || size > MAX_AUDIO_BYTES) throw new Error('audio too large');

  const safeSlug = stringValue(payload.name)
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'musik';
  const path = `${new Date().getUTCFullYear()}/${randomUUID().slice(0, 8)}--${safeSlug}.${extension}`;
  const bucket = database().storage.from('invitation-audio');
  const signed = await bucket.createSignedUploadUrl(path);
  if (signed.error) databaseError('createAudioUpload', signed.error);
  if (!signed.data) throw new Error('database_unavailable');
  return {
    path,
    signedUrl: signed.data.signedUrl,
    url: bucket.getPublicUrl(path).data.publicUrl
  };
}

type StorageItem = {
  name: string;
  id?: string | null;
  created_at?: string | null;
  metadata?: { size?: number } | null;
};

async function listAudioTracks() {
  const bucket = database().storage.from('invitation-audio');
  const root = await bucket.list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } });
  if (root.error) databaseError('listAudioTracks', root.error);
  const entries = (root.data || []) as StorageItem[];

  const tracks: { path: string; title: string; url: string; size: number; createdAt: string }[] = [];
  const collectFile = (prefix: string, item: StorageItem) => {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (!AUDIO_PATH_PATTERN.test(fullPath)) return;
    tracks.push({
      path: fullPath,
      title: audioDisplayTitle(item.name),
      url: bucket.getPublicUrl(fullPath).data.publicUrl,
      size: Number(item.metadata?.size) || 0,
      createdAt: stringValue(item.created_at)
    });
  };

  for (const entry of entries) {
    if (!entry.id && /^\d{4}$/.test(entry.name)) {
      const sub = await bucket.list(entry.name, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
      if (sub.error) databaseError('listAudioTracks', sub.error);
      for (const file of (sub.data || []) as StorageItem[]) collectFile(entry.name, file);
    } else {
      collectFile('', entry);
    }
  }

  return tracks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function deleteAudioTrack(payload: JsonRecord) {
  const path = stringValue(payload.path).trim();
  if (!path || path.includes('..') || !AUDIO_PATH_PATTERN.test(path)) {
    throw new Error('invalid audio path');
  }
  const bucket = database().storage.from('invitation-audio');
  const removed = await bucket.remove([path]);
  if (removed.error) databaseError('deleteAudioTrack', removed.error);
  return (removed.data?.length || 0) > 0;
}

async function searchGuestsForCheckIn(rawQuery: string) {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const client = database();
  const refToken = decodeInviteRef(trimmed.replace(/^ref:/i, '').toUpperCase());
  const base = client
    .from('guests')
    .select('id,invite_token,name,category,invited,rsvp,guest_count,checked_in_at');
  const safeNeedle = trimmed.replace(/[%_,]/g, '');
  if (!refToken && !safeNeedle) return [];
  const query = refToken
    ? base.eq('invite_token', refToken).limit(12)
    : base.ilike('name', `%${safeNeedle}%`).order('name', { ascending: true }).limit(12);
  const result = await query;
  const rows = value('searchGuestsForCheckIn', result as DatabaseResult<Array<Pick<GuestRow, 'id' | 'invite_token' | 'name' | 'category' | 'invited' | 'rsvp' | 'guest_count' | 'checked_in_at'>>>) || [];
  return rows.map(row => ({
    id: row.id,
    ref: encodeInviteRef(row.invite_token),
    name: row.name,
    category: stringValue(row.category),
    invited: Number(row.invited) || 2,
    rsvp: row.rsvp === 'yes' || row.rsvp === 'no' ? row.rsvp : '',
    guests: Number(row.guest_count) || 0,
    checkedInAt: stringValue(row.checked_in_at)
  }));
}

export async function callSupabase(action: string, payload: JsonRecord = {}) {
  const client = database();
  const adminRef = (action === 'getGuestById' || action === 'checkIn' || action === 'undoCheckIn') && stringValue(payload.guestId).startsWith('ref:');
  const refToken = decodeInviteRef(adminRef ? stringValue(payload.guestId).slice(4) : payload.inviteKey);
  let resolvedInvited: number | undefined;
  let priorCheckedInAt = '';
  if (refToken) {
    const result = await client.from('guests').select('id,invite_token,invited,checked_in_at').eq('invite_token', refToken).maybeSingle();
    const row = value(action, result as DatabaseResult<JsonRecord>);
    if (!row) {
      if (action === 'bootstrap') return { config: null, guest: null };
      if (action === 'getGuest') return null;
      if (action === 'getGuestById') return null;
      if (action === 'checkIn') return false;
      if (action === 'undoCheckIn') return { ok: false, id: '' };
      throw new Error('invalid invitation link');
    }
    if (row.invited !== undefined && row.invited !== null) resolvedInvited = Number(row.invited) || 1;
    priorCheckedInAt = stringValue(row.checked_in_at);
    // Existing RPCs keep using the same guest identity and legacy token pair.
    const key = stringValue(row.id) + '-' + stringValue(row.invite_token);
    payload = { ...payload, [adminRef ? 'guestId' : 'inviteKey']: key };
  }

  if (action === 'bootstrap') {
    const result = await client.rpc('invitation_bootstrap', { p_invite_key: stringValue(payload.inviteKey) });
    const data = value(action, result as DatabaseResult<JsonRecord>) || { config: null, guest: null };
    if (resolvedInvited !== undefined && data.guest && typeof data.guest === 'object') {
      const guestObj = data.guest as JsonRecord;
      if (guestObj.invited === undefined) {
        return { ...data, guest: { ...guestObj, invited: resolvedInvited } };
      }
    }
    return data;
  }
  if (action === 'dashboardData') {
    const [guests, wishes, config] = await Promise.all([listGuests(), listWishes(), readConfig()]);
    return { guests, wishes, config };
  }
  if (action === 'listGuests') return listGuests();
  if (action === 'getGuest') return findGuest(stringValue(payload.inviteKey));
  if (action === 'getGuestById') return findGuestForCheckIn(stringValue(payload.guestId));
  if (action === 'searchGuestsForCheckIn') return searchGuestsForCheckIn(stringValue(payload.query));
  if (action === 'undoCheckIn') {
    const id = stringValue(payload.guestId).replace(/-\d{8}$/, '');
    if (!id) throw new Error('invalid guest code');
    const result = await client.from('guests').update({ checked_in_at: null }).eq('id', id).select('id').maybeSingle();
    const row = value(action, result as DatabaseResult<JsonRecord>);
    if (!row) return { ok: false, id: '' };
    return { ok: true, id: stringValue(row.id) };
  }
  if (action === 'uploadImage') return uploadImage(payload);
  if (action === 'createAudioUpload') return createAudioUpload(payload);
  if (action === 'listAudioTracks') return listAudioTracks();
  if (action === 'deleteAudioTrack') return deleteAudioTrack(payload);
  if (action === 'upsertGuest') return upsertGuest(payload);
  if (action === 'deleteGuest') {
    const result = await client.from('guests').delete().eq('id', stringValue(payload.id)).select('id');
    const rows = value(action, result as DatabaseResult<JsonRecord[]>) || [];
    return rows.length > 0;
  }
  if (action === 'markGuestWaSent') {
    const waSentAt = payload.sent === false ? null : new Date().toISOString();
    const result = await client.from('guests').update({ wa_sent_at: waSentAt }).eq('id', stringValue(payload.id)).select('id').maybeSingle();
    const row = value(action, result as DatabaseResult<JsonRecord>);
    if (!row) throw new Error('guest not found');
    return waSentAt || '';
  }
  if (action === 'rsvp') {
    const result = await client.rpc('submit_rsvp', {
      p_invite_key: stringValue(payload.inviteKey),
      p_name: stringValue(payload.name),
      p_rsvp: stringValue(payload.rsvp),
      p_guest_count: Number(payload.guests)
    });
    value(action, result as DatabaseResult<boolean>);
    return null;
  }
  if (action === 'checkIn') {
    const result = await client.rpc('check_in_guest', { p_guest_code: stringValue(payload.guestId) });
    const raw = value(action, result as DatabaseResult<boolean | JsonRecord>);
    if (raw && typeof raw === 'object') {
      if (!raw.ok) return false;
      return {
        ok: true,
        alreadyCheckedIn: Boolean(raw.alreadyCheckedIn),
        checkedInAt: stringValue(raw.checkedInAt)
      };
    }
    if (!raw) return false;
    if (priorCheckedInAt) {
      return { ok: true, alreadyCheckedIn: true, checkedInAt: priorCheckedInAt };
    }
    return true;
  }
  if (action === 'listWishes') {
    if (payload.all === true) return listWishes();
    const result = await client.rpc('public_wishes', { p_invite_key: stringValue(payload.inviteKey), p_limit: 100 });
    return value(action, result as DatabaseResult<JsonRecord[]>) || [];
  }
  if (action === 'wishStatus') {
    const guest = await findGuest(stringValue(payload.inviteKey));
    if (!guest) throw new Error('invalid invitation link');
    const result = await client.from('wishes').select('id').eq('guest_id', guest.id).limit(2);
    const rows = value(action, result as DatabaseResult<JsonRecord[]>) || [];
    return { sentCount: rows.length, limit: 2 };
  }
  if (action === 'addWish') {
    const guest = await findGuest(stringValue(payload.inviteKey));
    if (!guest) throw new Error('invalid invitation link');
    const retryResult = await client.from('wishes').select('id,guest_id').eq('request_id', stringValue(payload.requestId)).maybeSingle();
    const existing = value(action, retryResult as DatabaseResult<JsonRecord>);
    if (existing) {
      if (existing.guest_id !== guest.id) throw new Error('invalid request id');
      return { id: stringValue(existing.id) };
    }
    const countResult = await client.from('wishes').select('id').eq('guest_id', guest.id).limit(2);
    const previous = value(action, countResult as DatabaseResult<JsonRecord[]>) || [];
    if (previous.length >= 2) throw new Error('wish_limit_reached');
    const result = await client.rpc('submit_wish', {
      p_invite_key: stringValue(payload.inviteKey),
      p_name: stringValue(payload.name),
      p_text: stringValue(payload.text),
      p_request_id: stringValue(payload.requestId)
    });
    const id = value(action, result as DatabaseResult<string>);
    return { id: stringValue(id) };
  }
  if (action === 'moderateWish') {
    const result = await client.from('wishes').update({ status: stringValue(payload.status) }).eq('id', stringValue(payload.id));
    value(action, result as DatabaseResult<null>);
    return null;
  }
  if (action === 'deleteWish') {
    const result = await client.from('wishes').delete().eq('id', stringValue(payload.id)).select('id');
    const rows = value(action, result as DatabaseResult<Array<Pick<WishRow, 'id'>>>) || [];
    return rows.length > 0;
  }
  if (action === 'getConfig') return readConfig();
  if (action === 'listConfigVersions') {
    const result = await client.from('invitation_config_versions')
      .select('id,data,note,created_at').order('id', { ascending: false }).limit(30);
    if (result.error?.code === 'PGRST205' || result.error?.code === '42P01') {
      console.warn(JSON.stringify({ scope: 'supabase', action, code: result.error.code, mode: 'history_not_installed' }));
      return [];
    }
    const rows = value(action, result as DatabaseResult<ConfigVersionRow[]>) || [];
    return rows.map(row => ({ id: Number(row.id), config: row.data, note: row.note, createdAt: row.created_at }));
  }
  if (action === 'saveConfig') {
    const result = await client.rpc('publish_invitation_config', {
      p_data: payload.config as JsonRecord,
      p_note: stringValue(payload.note)
    });
    if (result.error?.code === 'PGRST202') {
      // Older databases can publish safely before the optional history migration.
      // Permission, network, and other database errors must still fail normally.
      console.warn(JSON.stringify({ scope: 'supabase', action, code: result.error.code, mode: 'legacy_config' }));
      const legacy = await client.from('invitation_config').upsert({ id: 1, data: payload.config as JsonRecord }, { onConflict: 'id' });
      value(action, legacy as DatabaseResult<null>);
      return null;
    }
    return value(action, result as DatabaseResult<number>);
  }
  if (action === 'restoreConfigVersion') {
    const result = await client.rpc('restore_invitation_config_version', { p_version_id: Number(payload.id) });
    return value(action, result as DatabaseResult<JsonRecord>);
  }
  if (action === 'track') {
    const result = await client.rpc('mark_invitation_opened', {
      p_invite_key: stringValue(payload.inviteKey),
      p_event: stringValue(payload.event)
    });
    value(action, result as DatabaseResult<boolean>);
    return null;
  }
  throw new Error('unknown action');
}
