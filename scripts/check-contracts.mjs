/** Static contract guard for browser client -> Vercel API -> Supabase. */
import { readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const client = read('src/lib/api.ts');
const publicApi = read('api/public.ts');
const adminApi = read('api/admin.ts');
const data = read('server/data.ts');
const supabase = read('server/supabase.ts');
const migration = read('supabase/migrations/202609160001_initial_schema.sql');
const featureMigration = read('supabase/migrations/202611060001_rsvp_and_config_history.sql');
const giftMigration = read('supabase/migrations/202611270001_guest_wedding_gift.sql');
const p0Migration = read('supabase/migrations/202612070001_p0_fixes.sql');

const publicActions = ['bootstrap', 'getGuest', 'listWishes', 'wishStatus', 'rsvp', 'addWish', 'track'];
const adminActions = [
  'listGuests', 'getGuestById', 'searchGuestsForCheckIn', 'uploadImage', 'createAudioUpload', 'listAudioTracks', 'deleteAudioTrack', 'upsertGuest', 'deleteGuest',
  'markGuestWaSent', 'checkIn', 'undoCheckIn', 'moderateWish', 'deleteWish', 'getConfig', 'saveConfig', 'listConfigVersions', 'restoreConfigVersion', 'dashboardData'
];
const serverActions = [...new Set([...publicActions, ...adminActions])];

let failed = false;
const requireText = (source, marker, label) => {
  if (source.includes(marker)) return;
  failed = true;
  console.error(`✗ ${label}: ${marker}`);
};
const forbidText = (source, marker, label) => {
  if (!source.includes(marker)) return;
  failed = true;
  console.error(`✗ ${label}: ${marker}`);
};

const adminClientBlock = client.match(/const ADMIN_ACTIONS = new Set\(\[([\s\S]*?)\]\);/)?.[1] || '';
const adminApiBlock = adminApi.match(/const ACTIONS = new Set\(\[([\s\S]*?)\]\);/)?.[1] || '';
const publicApiBlock = publicApi.match(/const LIMITS[^=]*= \{([\s\S]*?)\};/)?.[1] || '';

for (const action of adminActions) {
  requireText(adminClientBlock, `'${action}'`, `client harus mengirim ${action} ke /api/admin`);
  requireText(adminApiBlock, `'${action}'`, `/api/admin harus mengizinkan ${action}`);
}
for (const action of publicActions) requireText(publicApiBlock, action, `/api/public harus mengizinkan ${action}`);
forbidText(publicApiBlock, 'getConfig', '/api/public tidak boleh membuka config tanpa token');
requireText(publicApi, "if (action === 'listWishes') return { inviteKey: invitationKey(body.inviteKey) }", 'listWishes publik wajib membawa invite token');
requireText(client, "action === 'listWishes' && payload.all === true", 'listWishes(all) harus memakai /api/admin');
requireText(data, 'return callSupabase(action, payload)', 'runtime harus selalu menggunakan Supabase');
for (const action of serverActions) requireText(supabase, `action === '${action}'`, `adapter Supabase belum menangani ${action}`);
for (const rpc of ['invitation_bootstrap', 'public_wishes', 'submit_rsvp', 'submit_wish', 'mark_invitation_opened', 'check_in_guest']) {
  requireText(migration, `function public.${rpc}`, `migration belum mendefinisikan RPC ${rpc}`);
}
requireText(migration, 'revoke all on table public.guests', 'akses anon/authenticated harus dicabut');
for (const rpc of ['invitation_bootstrap', 'publish_invitation_config', 'restore_invitation_config_version']) {
  requireText(featureMigration, `function public.${rpc}`, `migration fitur belum mendefinisikan ${rpc}`);
}
requireText(featureMigration, "'rsvp', v_guest.rsvp", 'bootstrap harus mengembalikan RSVP yang sudah tervalidasi');
requireText(featureMigration, 'revoke all on table public.invitation_config_versions', 'riwayat terbitan harus private');
requireText(giftMigration, 'show_wedding_gift boolean not null default true', 'Wedding Gift harus aktif secara default');
requireText(giftMigration, "'showWeddingGift', v_guest.show_wedding_gift", 'bootstrap harus membawa pengaturan hadiah tamu');
requireText(giftMigration, 'if not v_guest.show_wedding_gift then', 'detail hadiah harus disaring berdasarkan tamu');
requireText(p0Migration, "'invited', v_guest.invited", 'bootstrap harus membawa kuota kursi tamu');
requireText(p0Migration, 'p_guest_count > 2', 'submit_rsvp harus tetap fleksibel hingga 2 kursi');
requireText(p0Migration, "'alreadyCheckedIn'", 'check_in_guest harus mengembalikan status duplikasi check-in');

if (failed) process.exit(1);
console.log(`✓ Contract ${publicActions.length} public + ${adminActions.length} admin action sinkron dengan Supabase.`);
