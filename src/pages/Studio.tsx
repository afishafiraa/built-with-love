import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import AdminGate from '../components/AdminGate';
import { AdminIcon } from '../components/AdminIcons';
import { mergeConfig } from '../config/invitation';
import { LIBRARY, SLOTS, SLOT_SRC } from '../config/slots';
import { BODY_FONTS, DISPLAY_FONTS } from '../config/fonts';
import type { SlotDef } from '../config/slots';
import { cachePublished, fetchPublished, loadCached, loadDraft, publish, saveDraft } from '../lib/config';
import { api, backendReady } from '../lib/api';
import type { ConfigVersion, UploadedAudioTrack } from '../lib/api';
import { copyText } from '../lib/clipboard';
import { uploadAsset, uploadMode } from '../lib/upload';
import { uploadAudio } from '../lib/audio-upload';
import { parseYoutubeId } from '../lib/youtube';
import { slug } from '../lib/guest';
import {
  hardResetConfig,
  removeBuiltinTrack,
  softResetConfig,
  visibleBuiltinTracks
} from '../lib/studio-state';
import type { WeddingConfig } from '../types';

const UPLOAD_NOTE = {
  remote: 'Gambar disimpan di Supabase Storage melalui server yang terautentikasi.',
  local: 'Mode lokal: gambar hanya tersimpan di browser ini — atur Supabase di .env supaya foto ikut terbit ke tamu.'
};
const SLOT_DEF = Object.fromEntries(SLOTS.flatMap(g => g.items).map(it => [it.slot, it]));

const INK = '#2F2C26', PAPER = '#FBF8F0', SAGE = '#4A5343', RED = '#A93227', BG = '#EDEADF', PANEL = '#E3DFD2';

const pill: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  minHeight: 40,
  padding: '9px 15px',
  background: 'transparent',
  border: '1px solid rgba(47,44,38,.24)',
  borderRadius: 999,
  font: "500 10.5px/1 'Archivo', system-ui, sans-serif",
  letterSpacing: '.11em',
  textTransform: 'uppercase',
  cursor: 'pointer',
  color: INK,
  whiteSpace: 'nowrap'
};

const iconBtn: CSSProperties = {
  display: 'inline-grid',
  placeItems: 'center',
  width: 38,
  height: 38,
  padding: 0,
  border: '1px solid rgba(47,44,38,.18)',
  background: '#FFFFFF',
  borderRadius: 10,
  color: INK,
  cursor: 'pointer'
};

const roundIconBtn: CSSProperties = {
  ...iconBtn,
  width: 40,
  height: 40,
  borderRadius: '50%',
  background: PAPER
};

const dangerIconBtn: CSSProperties = {
  ...iconBtn,
  borderColor: 'rgba(169,50,39,.3)',
  color: RED,
  background: '#FFFDFC'
};

const label: CSSProperties = { font: "500 11px/1.15 'Archivo', system-ui, sans-serif", letterSpacing: '.14em', textTransform: 'uppercase', opacity: .62 };
const input: CSSProperties = { minHeight: 44, padding: '12px 13px', background: '#FFFFFF', border: '1px solid rgba(47,44,38,.16)', borderRadius: 10, font: "300 16px 'Archivo', system-ui, sans-serif", width: '100%', boxSizing: 'border-box', color: INK };
const linkBtn: CSSProperties = { minHeight: 36, padding: '0 6px', border: 0, background: 'none', cursor: 'pointer', font: "500 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.09em', textTransform: 'uppercase', color: SAGE };
const card: CSSProperties = { background: PAPER, border: '1px solid rgba(47,44,38,.1)', borderRadius: 18, padding: '22px 22px 24px' };

type Key = Exclude<keyof WeddingConfig, 'assets' | 'template' | 'lang' | 'deletedBuiltinTracks'>;
type Field = { key: Key; label: string; ph?: string; note?: string; area?: boolean; wide?: boolean; options?: { value: string; label: string }[] };

const GROUPS: { title: string; hint: string; isLang?: boolean; musicManager?: boolean; photos?: string[]; fields: Field[] }[] = [
  { title: 'Mempelai', hint: 'Nama, ilustrasi & orang tua', photos: ['v-groom-illustration', 'v-bride-illustration'], fields: [
    { key: 'groomName', label: 'Nama panggilan pria', ph: 'Ave' },
    { key: 'brideName', label: 'Nama panggilan wanita', ph: 'Mumu' },
    { key: 'groomFull', label: 'Nama lengkap pria' },
    { key: 'brideFull', label: 'Nama lengkap wanita' },
    { key: 'groomParents', label: 'Orang tua pria', wide: true },
    { key: 'brideParents', label: 'Orang tua wanita', wide: true },
    { key: 'groomInstagram', label: 'Instagram pria', ph: '@username', note: 'Tombol Instagram muncul di bawah nama. Kosongkan untuk menyembunyikan.' },
    { key: 'brideInstagram', label: 'Instagram wanita', ph: '@username' }
  ] },
  { title: 'Tipografi & tagar', hint: 'Huruf & hashtag', fields: [
    { key: 'displayFont', label: 'Huruf handwriting untuk judul & nama', options: DISPLAY_FONTS, note: 'Cookie adalah pilihan desain utama. Pilih "Font sendiri" hanya jika ingin memakai file font berlisensi di app/public/fonts/display.woff2 (atau .otf / .ttf).' },
    { key: 'bodyFont', label: 'Huruf teks', options: BODY_FONTS },
    { key: 'hashtag', label: 'Hashtag pernikahan', wide: true, ph: '#NamaKitaWedding', note: 'Tampil pada pita pembuka dan bagian penutup undangan.' }
  ] },
  { title: 'Acara', hint: 'Tanggal & jam', fields: [
    { key: 'dateISO', label: 'Waktu acara (ISO)', ph: '2027-01-03T09:00:00+07:00', note: 'Dipakai untuk hitung mundur dan tombol kalender.' },
    { key: 'dateLabel', label: 'Tanggal tampil (Indonesia)', ph: 'Minggu, 3 Januari 2027' },
    { key: 'dateLabelEn', label: 'Tanggal tampil (English)', ph: 'Sunday, 3 January 2027' },
    { key: 'akadTime', label: 'Jam akad', ph: '09.00 WIB' },
    { key: 'resepsiTime', label: 'Jam resepsi', ph: '11.00 WIB' }
  ] },
  { title: 'Lokasi', hint: 'Tempat & peta', fields: [
    { key: 'venue', label: 'Nama tempat' },
    { key: 'city', label: 'Kota' },
    { key: 'address', label: 'Alamat lengkap', area: true, wide: true },
    { key: 'mapsQuery', label: 'Kata kunci Google Maps', wide: true, note: 'Yang dicari di peta, mis. "Gedung Serbaguna Melati, Yogyakarta".' }
  ] },
  { title: 'Info hari acara', hint: 'Opsional · tampil pada hari H berdasarkan waktu WIB', fields: [
    { key: 'dayParking', label: 'Akses / parkir (Indonesia)', area: true, wide: true,
      ph: 'Contoh: Masuk melalui gerbang utama. Parkir mobil di belakang gedung dan motor di sisi timur. Ikuti arahan petugas.',
      note: 'Isi petunjuk yang sesuai dengan lokasi sebenarnya. Kosongkan jika tidak ada informasi tambahan.' },
    { key: 'dayParkingEn', label: 'Access / parking (English)', area: true, wide: true,
      ph: 'Example: Enter through the main gate. Car parking is behind the venue; motorcycle parking is on the east side. Please follow the attendants’ directions.',
      note: 'Terjemahan petunjuk parkir. Jika kosong, versi Indonesia ditampilkan pada undangan berbahasa Inggris.' },
    { key: 'dayContactName', label: 'Nama kontak panitia', ph: 'Contoh: Nama panitia — penerima tamu' },
    { key: 'dayContactPhone', label: 'Nomor kontak panitia', ph: '+62 8xx xxxx xxxx',
      note: 'Gunakan nomor panitia yang siap dihubungi pada hari H. Tamu dapat mengetuk nomor ini untuk menelepon.' }
  ] },
  { title: 'Love story', hint: 'Indonesia & English · kosongkan untuk menyembunyikan', fields: [1, 2, 3, 4].flatMap(n => [
    { key: ('story' + n + 'Year') as Key, label: 'Babak ' + n + ' — tahun' },
    { key: ('story' + n + 'Title') as Key, label: 'Babak ' + n + ' — judul Indonesia' },
    { key: ('story' + n + 'Body') as Key, label: 'Babak ' + n + ' — cerita Indonesia', area: true, wide: true },
    { key: ('story' + n + 'TitleEn') as Key, label: 'Chapter ' + n + ' — English title', ph: 'English version' },
    { key: ('story' + n + 'BodyEn') as Key, label: 'Chapter ' + n + ' — English story', ph: 'English version', area: true, wide: true,
      note: 'Jika dikosongkan, versi Indonesia tetap ditampilkan saat undangan memakai English.' }
  ]) },
  { title: 'Amplop digital', hint: 'Kosongkan untuk menyembunyikan kartu', fields: [
    { key: 'bank1Name', label: 'Bank 1 — nama' }, { key: 'bank1Acct', label: 'Bank 1 — nomor rekening' },
    { key: 'bank1Holder', label: 'Bank 1 — atas nama', wide: true },
    { key: 'bank2Name', label: 'Bank 2 — nama' }, { key: 'bank2Acct', label: 'Bank 2 — nomor rekening' },
    { key: 'bank2Holder', label: 'Bank 2 — atas nama', wide: true },
    { key: 'giftAddressLabel', label: 'Kartu alamat — judul' },
    { key: 'giftAddressHolder', label: 'Kartu alamat — penerima & telepon' },
    { key: 'giftAddress', label: 'Alamat kirim hadiah', area: true, wide: true }
  ] },
  { title: 'Musik & bahasa', hint: 'Pustaka musik & bahasa default', isLang: true, musicManager: true, fields: [
    { key: 'musicTitle', label: 'Judul lagu (opsional, untuk tampilan sistem media)', wide: true, ph: 'Contoh: Instrumental Akad' }
  ] }
];

export default function Studio() {
  return <AdminGate title="Studio Undangan" viewportLocked><StudioInner /></AdminGate>;
}

type PubState = 'idle' | 'publishing' | 'done' | 'error';

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(GROUPS.flatMap(group => group.fields.map(field => [field.key, field.label]))),
  musicUrl: 'Lagu latar aktif'
};

function configDifferences(current: WeddingConfig, older: WeddingConfig) {
  const changes: { label: string; current: string; older: string }[] = [];
  for (const key of Object.keys(current) as (keyof WeddingConfig)[]) {
    if (key === 'assets') {
      const slots = new Set([...Object.keys(current.assets), ...Object.keys(older.assets)]);
      for (const slot of slots) {
        if (current.assets[slot] !== older.assets[slot]) {
          changes.push({
            label: `Aset: ${SLOT_DEF[slot]?.label || slot}`,
            current: current.assets[slot] ? 'Gambar kustom' : 'Bawaan',
            older: older.assets[slot] ? 'Gambar kustom' : 'Bawaan'
          });
        }
      }
    } else if (key === 'deletedBuiltinTracks') {
      const curList = (current.deletedBuiltinTracks || []).join(', ');
      const oldList = (older.deletedBuiltinTracks || []).join(', ');
      if (curList !== oldList) {
        changes.push({ label: 'Daftar lagu bawaan dihapus', current: curList || '—', older: oldList || '—' });
      }
    } else if (current[key] !== older[key]) {
      changes.push({ label: FIELD_LABELS[key] || key, current: String(current[key] || '—'), older: String(older[key] || '—') });
    }
  }
  return changes;
}

function StudioInner() {
  const [cfg, setCfg] = useState<WeddingConfig>(() => loadDraft() || loadCached());
  const [publishedJson, setPublishedJson] = useState(() => JSON.stringify(loadCached()));
  const [tab, setTab] = useState<'content' | 'assets'>('content');
  const [previewKey, setPreviewKey] = useState(0);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [confirmSoftReset, setConfirmSoftReset] = useState(false);
  const [pub, setPub] = useState<PubState>('idle');
  const [pubErr, setPubErr] = useState('');
  const [publishNote, setPublishNote] = useState('');
  const [history, setHistory] = useState<ConfigVersion[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewGuest, setPreviewGuest] = useState('Budi Santoso');
  const [previewDay, setPreviewDay] = useState(false);
  const previewSrc = '/?preview=1' + (previewGuest.trim() ? '&to=' + encodeURIComponent(slug(previewGuest)) : '') + (previewDay ? '&previewDay=1' : '');
  const narrow = useNarrow(980);

  const touched = useRef(false);
  useEffect(() => {
    const hadDraft = !!loadDraft();
    if (!hadDraft) saveDraft(cfg);
    fetchPublished().then(p => {
      setPublishedJson(JSON.stringify(p));
      if (!hadDraft && !touched.current) { setCfg(p); saveDraft(p); }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const publishedConfig = useMemo(() => softResetConfig(publishedJson), [publishedJson]);
  const dirty = JSON.stringify(cfg) !== JSON.stringify(publishedConfig);
  const selectedHistory = history.find(version => version.id === selectedVersion);
  const differences = selectedHistory
    ? configDifferences(publishedConfig, mergeConfig(selectedHistory.config))
    : [];

  const loadHistory = async () => {
    if (!backendReady) return;
    setHistoryBusy(true); setHistoryError('');
    try {
      const versions = await api.listConfigVersions();
      setHistory(versions);
      setSelectedVersion(cur => cur && versions.some(version => version.id === cur) ? cur : versions[0]?.id || null);
    } catch (error) { setHistoryError(error instanceof Error ? error.message : 'Gagal memuat riwayat.'); }
    finally { setHistoryBusy(false); }
  };

  const englishKeys: (keyof WeddingConfig)[] = [
    'dateLabelEn',
    ...(cfg.dayParking.trim() ? ['dayParkingEn' as keyof WeddingConfig] : []),
    'story1TitleEn', 'story1BodyEn',
    'story2TitleEn', 'story2BodyEn',
    'story3TitleEn', 'story3BodyEn',
    'story4TitleEn', 'story4BodyEn'
  ];
  const englishFilled = englishKeys.filter(key => String(cfg[key] || '').trim()).length;
  const englishComplete = englishFilled === englishKeys.length;

  const update = (next: WeddingConfig) => {
    touched.current = true;
    setCfg(next);
    saveDraft(next);
    if (pub !== 'publishing') setPub('idle');
  };

  const set = (key: Key, value: string) => {
    update({ ...cfg, [key]: value });
  };

  const setAsset = (slot: string, url: string) => {
    const assets = { ...cfg.assets };
    if (url) assets[slot] = url; else delete assets[slot];
    update({ ...cfg, assets });
  };

  const onPublish = async () => {
    if (Object.values(cfg.assets).some(u => u.startsWith('data:'))) {
      setPub('error');
      setPubErr('ada gambar yang diunggah saat mode lokal. Unggah ulang gambar itu sekarang (Supabase sudah aktif) lalu terbitkan lagi.');
      return;
    }
    setPub('publishing'); setPubErr('');
    try {
      await publish(cfg, publishNote.trim());
      setPublishedJson(JSON.stringify(cfg));
      setPublishNote('');
      setPub('done');
      if (historyOpen) await loadHistory();
    } catch (e) { setPub('error'); setPubErr((e as Error).message); }
  };

  const onRestore = async (version: ConfigVersion) => {
    if (!window.confirm(`Pulihkan versi #${version.id}? Draf saat ini akan diganti dan tamu langsung melihat versi tersebut.`)) return;
    setHistoryBusy(true); setHistoryError('');
    try {
      const restored = mergeConfig(await api.restoreConfigVersion(version.id));
      cachePublished(restored);
      update(restored);
      setPublishedJson(JSON.stringify(restored));
      setPub('done');
      await loadHistory();
    } catch (error) { setHistoryError(error instanceof Error ? error.message : 'Gagal memulihkan versi.'); }
    finally { setHistoryBusy(false); }
  };

  // Soft Reset: revert draft back to the latest published version (previous saved changes)
  const onSoftReset = () => {
    if (!dirty) return;
    if (!confirmSoftReset) {
      setConfirmSoftReset(true);
      window.setTimeout(() => setConfirmSoftReset(false), 3000);
      return;
    }
    setConfirmSoftReset(false);
    update(softResetConfig(publishedJson));
    setPreviewKey(k => k + 1);
  };

  // Hard Reset: revert draft back to the initial factory template
  const onHardReset = () => {
    const confirmed = window.confirm(
      'Hard Reset: Kembalikan seluruh teks, musik, dan ornamen draf ke setelan template awal sekali?\n\n'
      + 'Catatan: Versi undangan yang sedang terbit di server tidak berubah selama kamu belum menekan tombol Terbitkan.'
    );
    if (!confirmed) return;
    setConfirmSoftReset(false);
    update(hardResetConfig());
    setPreviewKey(k => k + 1);
  };

  const onCopyJson = async () => {
    if (!await copyText(JSON.stringify(cfg, null, 2))) return;
    setJsonCopied(true);
    window.setTimeout(() => setJsonCopied(false), 1800);
  };

  const status = !backendReady
    ? { text: 'Mode lokal — Supabase belum diatur. Salin JSON sebagai backup sebelum menerbitkan.', color: '#8A5A12', bg: '#F5E7D8' }
    : pub === 'publishing' ? { text: 'Menerbitkan…', color: INK, bg: PANEL }
    : pub === 'error' ? { text: 'Gagal menerbitkan: ' + pubErr, color: RED, bg: '#F5E0DC' }
    : dirty ? { text: 'Draf tersimpan di browser ini · belum diterbitkan (klik Reset untuk kembali ke versi terbit terakhir)', color: '#8A5A12', bg: '#F5E7D8' }
    : { text: '✓ Sama dengan versi yang dilihat tamu', color: SAGE, bg: '#E3E8DC' };

  const coupleShort = (cfg.groomName || 'Ave') + ' & ' + (cfg.brideName || 'Mumu');

  const previewPanel = (
    <div style={{ borderLeft: narrow ? 0 : '1px solid rgba(47,44,38,.12)', background: PANEL, display: 'grid', gridTemplateRows: 'auto auto 1fr', minHeight: 0, height: '100%' }}>
      <div style={{ padding: '18px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid rgba(47,44,38,.12)' }}>
        <div>
          <div style={{ font: "500 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.18em', textTransform: 'uppercase', opacity: .58 }}>Pratinjau langsung</div>
          <div style={{ marginTop: 5, fontFamily: "'Bodoni Moda', serif", fontSize: 17 }}>{coupleShort}</div>
        </div>
        <div style={{ display: 'flex', gap: 7 }}>
          <button type="button" onClick={() => setPreviewKey(k => k + 1)} title="Muat ulang pratinjau" aria-label="Muat ulang pratinjau" style={roundIconBtn}>
            <AdminIcon name="refresh" size={16} />
          </button>
          <a href={previewSrc} target="_blank" rel="noreferrer" title="Buka pratinjau di tab baru" aria-label="Buka pratinjau di tab baru" style={{ ...roundIconBtn, textDecoration: 'none' }}>
            <AdminIcon name="external" size={16} />
          </a>
          {narrow && (
            <button type="button" onClick={() => setShowPreview(false)} title="Tutup pratinjau" aria-label="Tutup pratinjau" style={roundIconBtn}>
              <AdminIcon name="close" size={16} />
            </button>
          )}
        </div>
      </div>
      <div style={{ padding: '12px 22px', borderBottom: '1px solid rgba(47,44,38,.12)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <label htmlFor="st-preview-guest" style={{ ...label, whiteSpace: 'nowrap' }}>Tamu contoh</label>
        <input id="st-preview-guest" value={previewGuest} onChange={e => setPreviewGuest(e.target.value)} placeholder="Nama tamu" className="st-in"
          style={{ ...input, flex: '1 1 140px', minWidth: 0, padding: '9px 12px', fontSize: 13 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: 11 }}>
          <input type="checkbox" checked={previewDay} onChange={e => setPreviewDay(e.target.checked)} /> Hari H
        </label>
      </div>
      <div style={{ minHeight: 0, display: 'grid', placeItems: 'center', padding: 22, overflow: 'hidden' }}>
        <div style={{ boxSizing: 'border-box', height: '100%', maxHeight: 818, maxWidth: '100%', aspectRatio: '408/818', borderRadius: 34, overflow: 'hidden', border: '9px solid ' + INK, boxShadow: '0 26px 60px rgba(47,44,38,.32)', background: '#FBF6EC' }}>
          <iframe key={previewKey} src={previewSrc} title="Pratinjau undangan" style={{ width: '100%', height: '100%', border: 0, display: 'block' }} />
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) 470px', background: BG, color: INK, fontFamily: "'Archivo', system-ui, sans-serif", overflow: 'hidden' }}>
      <div style={{ minWidth: 0, overflowY: 'auto', padding: narrow ? '24px 20px 110px' : '26px 32px 90px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
          <div>
            <div style={{ font: "600 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.22em', textTransform: 'uppercase', color: RED }}>Studio Undangan</div>
            <h1 style={{ margin: '8px 0 0', fontFamily: "'Bodoni Moda', serif", fontWeight: 400, fontSize: narrow ? 32 : 40, lineHeight: 1.05 }}>Atur isi undangan</h1>
            <p style={{ margin: '8px 0 0', maxWidth: 540, font: "300 13px/1.7 'Archivo', system-ui, sans-serif", opacity: .72, textWrap: 'pretty' } as CSSProperties}>
              Perubahan langsung tersimpan di draf dan tampil pada pratinjau. Gunakan <b style={{ fontWeight: 600 }}>Reset</b> untuk membatalkan draf ke setelan terbitan terakhir, atau <b style={{ fontWeight: 600 }}>Terbitkan</b> agar dilihat tamu.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={onCopyJson}
              title={jsonCopied ? 'JSON tersalin' : 'Salin konfigurasi JSON'}
              aria-label={jsonCopied ? 'JSON tersalin' : 'Salin konfigurasi JSON'}
              style={{
                ...roundIconBtn,
                background: jsonCopied ? '#E3E8DC' : PAPER,
                borderColor: jsonCopied ? SAGE : 'rgba(47,44,38,.2)',
                color: jsonCopied ? SAGE : INK
              }}
            >
              <AdminIcon name={jsonCopied ? 'check' : 'copy'} size={16} />
            </button>
            <button
              type="button"
              onClick={onSoftReset}
              disabled={!dirty}
              title="Kembalikan draf ke perubahan terakhir yang sudah diterbitkan"
              style={{ ...pill, opacity: dirty ? 1 : .42, cursor: dirty ? 'pointer' : 'default' }}
            >
              <AdminIcon name="undo" size={15} />
              <span>{confirmSoftReset ? 'Batalkan draf?' : 'Reset'}</span>
            </button>
            <button
              type="button"
              onClick={onHardReset}
              title="Kembalikan seluruh isi ke setelan template awal sekali"
              style={{ ...pill, borderColor: 'rgba(169,50,39,.42)', color: RED }}
            >
              Hard Reset
            </button>
            <button
              type="button"
              onClick={onPublish}
              disabled={!backendReady || pub === 'publishing' || !dirty}
              style={{ ...pill, background: SAGE, borderColor: SAGE, color: PAPER, opacity: !backendReady || !dirty ? .45 : 1, cursor: !backendReady || !dirty ? 'default' : 'pointer' }}
            >
              {pub === 'publishing' ? 'Menerbitkan…' : 'Terbitkan'}
            </button>
          </div>
        </div>

        <div role="status" style={{ marginTop: 18, padding: '10px 14px', borderRadius: 12, background: status.bg, color: status.color, font: "400 12px/1.5 'Archivo', system-ui, sans-serif" }}>{status.text}</div>

        <div style={{ marginTop: 14, display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 10 }}>
          <label style={{ display: 'grid', gap: 5, flex: '1 1 230px' }}>
            <span style={label}>Catatan versi saat terbit (opsional)</span>
            <input value={publishNote} onChange={e => setPublishNote(e.target.value)} maxLength={120} placeholder="Contoh: Perbaikan jam acara" style={input} />
          </label>
          <button type="button" onClick={() => { const next = !historyOpen; setHistoryOpen(next); if (next) void loadHistory(); }} disabled={!backendReady} style={pill}>
            {historyOpen ? 'Tutup riwayat' : 'Riwayat terbitan'}
          </button>
        </div>

        {historyOpen && <div style={{ ...card, marginTop: 16 }}>
          <GroupHead title="Riwayat terbitan" hint="30 versi terbaru" />
          <p style={{ font: "300 12px/1.6 'Archivo', system-ui, sans-serif", opacity: .7 }}>Pilih versi untuk membandingkannya dengan undangan yang sedang terbit. Pemulihan akan membuat versi baru sehingga perubahan tetap tercatat.</p>
          {historyError && <p role="alert" style={{ color: RED, fontSize: 12 }}>{historyError}</p>}
          {historyBusy && <p role="status" style={{ fontSize: 12 }}>Memuat riwayat…</p>}
          {!historyBusy && !historyError && !history.length && <p style={{ fontSize: 12 }}>Riwayat terbitan belum tersedia. Kamu tetap bisa menerbitkan perubahan undangan.</p>}
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            {history.map(version => <button key={version.id} type="button" onClick={() => setSelectedVersion(version.id)}
              aria-pressed={selectedVersion === version.id}
              style={{ ...pill, justifyContent: 'flex-start', borderRadius: 10, textTransform: 'none', letterSpacing: 0, whiteSpace: 'normal', textAlign: 'left', background: selectedVersion === version.id ? '#E3E8DC' : 'transparent' }}>
              #{version.id} · {new Date(version.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} {version.note ? `· ${version.note}` : ''}
            </button>)}
          </div>
          {selectedHistory && <div style={{ marginTop: 16, borderTop: '1px solid rgba(47,44,38,.14)', paddingTop: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{differences.length ? `${differences.length} perbedaan dari versi terbit saat ini` : 'Versi ini sama dengan yang sedang terbit'}</div>
            {!!differences.length && <div style={{ maxHeight: 280, overflowY: 'auto', marginTop: 10, display: 'grid', gap: 8 }}>
              {differences.map((change, index) => <div key={`${change.label}-${index}`} style={{ padding: 10, borderRadius: 8, background: '#F3EFE5', fontSize: 11.5, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                <strong>{change.label}</strong>
                <div>Saat ini: {change.current.length > 160 ? change.current.slice(0, 160) + '…' : change.current}</div>
                <div>Versi #{selectedHistory.id}: {change.older.length > 160 ? change.older.slice(0, 160) + '…' : change.older}</div>
              </div>)}
            </div>}
            <button type="button" onClick={() => onRestore(selectedHistory)} disabled={historyBusy || !differences.length} style={{ ...pill, marginTop: 12, color: PAPER, background: SAGE, borderColor: SAGE, opacity: historyBusy || !differences.length ? .5 : 1 }}>
              Pulihkan versi #{selectedHistory.id}
            </button>
          </div>}
        </div>}

        <div style={{ display: 'flex', gap: 6, margin: '22px 0 22px', padding: 5, background: PANEL, borderRadius: 999, width: 'max-content' }}>
          {(['content', 'assets'] as const).map(k => (
            <button key={k} type="button" onClick={() => setTab(k)} style={{ minHeight: 42, padding: '10px 20px', border: 0, borderRadius: 999, cursor: 'pointer', background: tab === k ? INK : 'transparent', color: tab === k ? PAPER : INK, font: "500 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.14em', textTransform: 'uppercase' }}>
              {k === 'content' ? 'Konten' : 'Aset gambar'}
            </button>
          ))}
        </div>

        {tab === 'content' ? (
          <div style={{ display: 'grid', gap: 22 }}>
            <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', padding: '14px 16px', border: '1px solid ' + (englishComplete ? 'rgba(74,83,67,.22)' : 'rgba(138,90,18,.24)'), borderRadius: 14, background: englishComplete ? '#E3E8DC' : '#F5E7D8' }}>
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: englishComplete ? SAGE : '#8A5A12' }}>{englishComplete ? 'Terjemahan English lengkap' : 'Terjemahan English belum lengkap'}</div>
                <div style={{ marginTop: 4, fontSize: 11.5, lineHeight: 1.55, opacity: .68 }}>
                  {englishFilled}/{englishKeys.length} field tanggal dan cerita English terisi. Field kosong akan memakai versi Indonesia.
                </div>
              </div>
              <span style={{ minWidth: 50, padding: '7px 10px', borderRadius: 999, background: PAPER, textAlign: 'center', fontSize: 11, fontWeight: 600 }}>{Math.round(englishFilled / englishKeys.length * 100)}%</span>
            </div>

            {GROUPS.map(g => (
              <div key={g.title} style={card}>
                <GroupHead title={g.title} hint={g.hint} />
                {g.photos && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,160px))', gap: 14 }}>
                      {g.photos.map(slot => <SlotCard key={slot} def={SLOT_DEF[slot]} url={cfg.assets[slot] || ''} onSet={url => setAsset(slot, url)} onPick={() => {}} />)}
                    </div>
                    <div style={{ marginTop: 8, font: "300 11px/1.6 'Archivo', system-ui, sans-serif", opacity: .62 }}>
                      Gunakan ilustrasi karakter dengan latar transparan. Kedua karakter tampil bersebelahan tanpa frame; foto mempelai lama tidak ditampilkan. {UPLOAD_NOTE[uploadMode]}
                    </div>
                  </div>
                )}

                {g.musicManager && (
                  <MusicLibraryManager
                    cfg={cfg}
                    publishedMusicUrl={publishedConfig.musicUrl}
                    onSelect={(url, title) => update({ ...cfg, musicUrl: url, musicTitle: title })}
                    onRemoveBuiltin={url => update(removeBuiltinTrack(cfg, url))}
                  />
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))', gap: 14, marginTop: 16 }}>
                  {g.fields.map(f => (
                    <label key={f.key} style={{ display: 'grid', gap: 6, gridColumn: f.wide ? '1 / -1' : 'auto', alignContent: 'start' }}>
                      <span style={label}>{f.label}</span>
                      {f.options
                        ? <select value={cfg[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} style={{ ...input, appearance: 'auto', cursor: 'pointer' }} className="st-in">
                            {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                        : f.area
                        ? <textarea value={cfg[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} rows={3} placeholder={f.ph} style={{ ...input, lineHeight: 1.6, resize: 'vertical' }} className="st-in" />
                        : <input value={cfg[f.key] ?? ''} onChange={e => set(f.key, e.target.value)} placeholder={f.ph} style={input} className="st-in" />}
                      {f.key === 'dateISO' && isNaN(new Date(cfg.dateISO).getTime()) && (
                        <span style={{ font: "300 11px/1.5 'Archivo', system-ui, sans-serif", color: RED }}>Format belum valid — contoh: 2027-01-03T09:00:00+07:00</span>
                      )}
                      {f.note && <span style={{ font: "300 11px/1.6 'Archivo', system-ui, sans-serif", opacity: .6, textWrap: 'pretty' } as CSSProperties}>{f.note}</span>}
                    </label>
                  ))}
                </div>

                {g.isLang && (
                  <div style={{ marginTop: 16 }}>
                    <div style={{ ...label, marginBottom: 8 }}>Bahasa default saat tamu membuka undangan</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {(['id', 'en'] as const).map(l => (
                        <button key={l} type="button" onClick={() => update({ ...cfg, lang: l })} style={{ minHeight: 42, padding: '10px 18px', border: '1px solid rgba(47,44,38,.16)', borderRadius: 999, cursor: 'pointer', background: cfg.lang === l ? SAGE : 'transparent', color: cfg.lang === l ? PAPER : INK, font: "500 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.12em', textTransform: 'uppercase' }}>
                          {l === 'id' ? 'Bahasa Indonesia' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <AssetsTab assets={cfg.assets} onSet={setAsset} />
        )}
      </div>

      {!narrow && previewPanel}
      {narrow && !showPreview && (
        <button type="button" onClick={() => setShowPreview(true)} style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 20, minHeight: 44, padding: '14px 20px', background: INK, color: PAPER, border: 0, borderRadius: 999, boxShadow: '0 14px 34px rgba(47,44,38,.3)', font: "500 10.5px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.14em', textTransform: 'uppercase', cursor: 'pointer' }}>
          Lihat pratinjau
        </button>
      )}
      {narrow && showPreview && <div style={{ position: 'fixed', inset: 0, zIndex: 30 }}>{previewPanel}</div>}
      <style>{`.st-in:focus{border-color:${RED}!important}`}</style>
    </div>
  );
}

function GroupHead({ title, hint }: { title: string; hint: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 4 }}>
      <div style={{ fontFamily: "'Bodoni Moda', serif", fontSize: 21, whiteSpace: 'nowrap' }}>{title}</div>
      <div style={{ flex: 1, height: 1, background: 'rgba(47,44,38,.12)' }} />
      <div style={{ font: "500 10.5px/1.3 'Archivo', system-ui, sans-serif", letterSpacing: '.12em', textTransform: 'uppercase', opacity: .55, textAlign: 'right' }}>{hint}</div>
    </div>
  );
}

function formatMegabytes(bytes: number) {
  if (!bytes || bytes < 1) return '';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function MusicLibraryManager({ cfg, publishedMusicUrl, onSelect, onRemoveBuiltin }: {
  cfg: WeddingConfig;
  publishedMusicUrl: string;
  onSelect: (url: string, title: string) => void;
  onRemoveBuiltin: (url: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const [uploadedTracks, setUploadedTracks] = useState<UploadedAudioTrack[]>([]);
  const [loadingList, setLoadingList] = useState(backendReady);
  const [busyUpload, setBusyUpload] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [previewingUrl, setPreviewingUrl] = useState<string | null>(null);
  const [ytInput, setYtInput] = useState(() => parseYoutubeId(cfg.musicUrl) ? cfg.musicUrl : '');
  const [error, setError] = useState('');

  const loadStorageTracks = useCallback(async () => {
    if (!backendReady) { setLoadingList(false); return; }
    setLoadingList(true);
    try {
      const tracks = await api.listAudioTracks();
      setUploadedTracks(tracks);
    } catch {
      // Storage listing is non-blocking if bucket is empty or offline in dev
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => { void loadStorageTracks(); }, [loadStorageTracks]);

  const stopPreview = useCallback(() => {
    audioPreviewRef.current?.pause();
    audioPreviewRef.current = null;
    setPreviewingUrl(null);
  }, []);

  useEffect(() => () => stopPreview(), [stopPreview]);

  const togglePreview = (url: string) => {
    if (!url) return;
    if (previewingUrl === url) {
      stopPreview();
      return;
    }
    stopPreview();
    const element = new Audio(url);
    element.volume = 0.5;
    element.addEventListener('ended', () => setPreviewingUrl(cur => cur === url ? null : cur));
    audioPreviewRef.current = element;
    setPreviewingUrl(url);
    element.play().catch(() => {
      setPreviewingUrl(null);
      setError('Gagal memutar pratinjau lagu.');
    });
  };

  const handleUpload = async (file?: File | null) => {
    if (!file) return;
    setBusyUpload(true);
    setError('');
    try {
      const uploaded = await uploadAudio(file);
      onSelect(uploaded.url, uploaded.title);
      await loadStorageTracks();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload musik gagal.');
    } finally {
      setBusyUpload(false);
    }
  };

  const handleDeleteStorage = async (track: UploadedAudioTrack) => {
    const inPublished = publishedMusicUrl === track.url;
    const warning = inPublished
      ? `\n\nPeringatan: Lagu ini sedang dipakai pada undangan yang sudah terbit. Jika dihapus, segera pilih lagu lain lalu klik Terbitkan.`
      : '';
    if (!window.confirm(`Hapus lagu "${track.title}" secara permanen dari Supabase Storage?${warning}`)) return;

    setDeletingPath(track.path);
    setError('');
    if (previewingUrl === track.url) stopPreview();
    try {
      await api.deleteAudioTrack(track.path);
      setUploadedTracks(list => list.filter(item => item.path !== track.path));
      if (cfg.musicUrl === track.url) onSelect('', '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal menghapus lagu dari Storage.');
    } finally {
      setDeletingPath(null);
    }
  };

  const handleDeleteBuiltin = (url: string, trackLabel: string) => {
    if (!window.confirm(`Hapus lagu bawaan "${trackLabel}" dari daftar pilihan Studio?\n\n(Kamu dapat mengembalikannya kapan saja lewat Hard Reset).`)) return;
    if (previewingUrl === url) stopPreview();
    onRemoveBuiltin(url);
  };

  const handleApplyYoutube = () => {
    const trimmed = ytInput.trim();
    const id = parseYoutubeId(trimmed);
    if (!id) {
      setError('Link YouTube tidak valid. Gunakan link youtube.com/watch?v=... atau youtu.be/...');
      return;
    }
    setError('');
    stopPreview();
    onSelect(trimmed, cfg.musicTitle.trim() || `YouTube (${id})`);
  };

  const activeYoutubeId = parseYoutubeId(cfg.musicUrl);
  const builtinTracks = visibleBuiltinTracks(cfg);

  const rowStyle = (active: boolean): CSSProperties => ({
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    padding: '11px 14px',
    borderRadius: 12,
    border: active ? '1.5px solid ' + SAGE : '1px solid rgba(47,44,38,.14)',
    background: active ? '#F3F6EE' : '#FFFFFF'
  });

  const activeBadge = (
    <span style={{ display: 'inline-block', marginLeft: 8, padding: '3px 8px', borderRadius: 999, background: '#E3E8DC', color: SAGE, fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase' }}>
      Aktif
    </span>
  );

  return (
    <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
      {/* Upload Box */}
      <div style={{ padding: '14px 16px', border: '1px dashed rgba(47,44,38,.26)', borderRadius: 14, background: '#FFFFFF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Unggah lagu baru ke Supabase Storage</div>
          <div style={{ marginTop: 3, fontSize: 11.5, opacity: .66 }}>
            Format MP3, M4A, MP4, WAV, OGG, atau AAC · <strong>Maksimal 10 MB / lagu</strong>
          </div>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".mp3,.m4a,.mp4,.wav,.ogg,.aac,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/aac,video/mp4"
            hidden
            onChange={event => { void handleUpload(event.target.files?.[0]); event.target.value = ''; }}
          />
          <button
            type="button"
            disabled={busyUpload || !backendReady}
            onClick={() => fileRef.current?.click()}
            style={{ ...pill, background: SAGE, borderColor: SAGE, color: PAPER, opacity: busyUpload || !backendReady ? .5 : 1 }}
          >
            <AdminIcon name="upload" size={15} />
            <span>{busyUpload ? 'Mengunggah…' : 'Upload lagu'}</span>
          </button>
        </div>
      </div>

      {error && <div role="alert" style={{ fontSize: 12, color: RED }}>{error}</div>}

      {/* YouTube Link Option */}
      <div style={{ padding: '12px 14px', border: '1px solid rgba(47,44,38,.14)', borderRadius: 12, background: '#FFFFFF', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <input
          value={ytInput}
          onChange={event => { setYtInput(event.target.value); setError(''); }}
          placeholder="Atau tempel link YouTube / YouTube Music (youtu.be/...)"
          className="st-in"
          style={{ ...input, flex: '1 1 240px', minWidth: 0, padding: '8px 12px', fontSize: 12.5 }}
        />
        <button
          type="button"
          disabled={!ytInput.trim()}
          onClick={handleApplyYoutube}
          style={{ ...pill, minHeight: 36, padding: '6px 14px', opacity: ytInput.trim() ? 1 : .5 }}
        >
          Gunakan YouTube
        </button>
      </div>

      {/* Track List */}
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ ...label, fontSize: 10 }}>Daftar pustaka lagu ({1 + (activeYoutubeId ? 1 : 0) + uploadedTracks.length + builtinTracks.length})</div>

        {/* Active YouTube Track */}
        {activeYoutubeId && (
          <div style={rowStyle(true)}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{cfg.musicTitle || `YouTube (${activeYoutubeId})`}</strong>
              {activeBadge}
              <div style={{ marginTop: 2, fontSize: 11, opacity: .6, overflowWrap: 'anywhere' }}>
                YouTube Embed · {cfg.musicUrl}
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => { setYtInput(''); onSelect('', ''); }}
                title="Hapus link YouTube aktif"
                aria-label="Hapus link YouTube aktif"
                style={dangerIconBtn}
              >
                <AdminIcon name="trash" size={15} />
              </button>
            </div>
          </div>
        )}

        {/* System Synth Fallback */}
        <div style={rowStyle(!cfg.musicUrl)}>
          <div>
            <strong style={{ fontSize: 13 }}>Nada lembut bawaan (Tanpa file MP3)</strong>
            {!cfg.musicUrl && activeBadge}
            <div style={{ marginTop: 2, fontSize: 11, opacity: .58 }}>Fallback otomatis sistem · tidak memakai kuota storage</div>
          </div>
          {cfg.musicUrl && (
            <button type="button" onClick={() => onSelect('', '')} style={{ ...pill, minHeight: 36, padding: '6px 12px' }}>
              Gunakan
            </button>
          )}
        </div>

        {/* Uploaded Storage Songs */}
        {loadingList && <div style={{ fontSize: 12, opacity: .6, padding: '4px 2px' }}>Memuat lagu di Storage…</div>}
        {uploadedTracks.map(track => {
          const active = cfg.musicUrl === track.url;
          const isPlaying = previewingUrl === track.url;
          const sizeText = formatMegabytes(track.size);
          return (
            <div key={track.path} style={rowStyle(active)}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{track.title}</strong>
                {active && activeBadge}
                <div style={{ marginTop: 2, fontSize: 11, opacity: .6 }}>
                  Supabase Storage{sizeText ? ` · ${sizeText}` : ''}
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => togglePreview(track.url)}
                  title={isPlaying ? 'Hentikan tes lagu' : 'Putar tes lagu'}
                  aria-label={isPlaying ? `Hentikan tes ${track.title}` : `Putar tes ${track.title}`}
                  style={{ ...iconBtn, background: isPlaying ? '#E3E8DC' : '#fff', color: isPlaying ? SAGE : INK }}
                >
                  <AdminIcon name={isPlaying ? 'stop' : 'play'} size={15} />
                </button>
                {!active && (
                  <button type="button" onClick={() => onSelect(track.url, track.title)} style={{ ...pill, minHeight: 36, padding: '6px 12px' }}>
                    Gunakan
                  </button>
                )}
                <button
                  type="button"
                  disabled={deletingPath === track.path}
                  onClick={() => void handleDeleteStorage(track)}
                  title="Hapus lagu dari Supabase Storage"
                  aria-label={`Hapus ${track.title} dari Storage`}
                  style={{ ...dangerIconBtn, opacity: deletingPath === track.path ? .45 : 1 }}
                >
                  <AdminIcon name="trash" size={15} />
                </button>
              </div>
            </div>
          );
        })}

        {/* Built-in Songs (Deletable) */}
        {builtinTracks.map(track => {
          const active = cfg.musicUrl === track.value;
          const isPlaying = previewingUrl === track.value;
          return (
            <div key={track.value} style={rowStyle(active)}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{track.label}</strong>
                {active && activeBadge}
                <div style={{ marginTop: 2, fontSize: 11, opacity: .6 }}>Lagu bawaan aplikasi</div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => togglePreview(track.value)}
                  title={isPlaying ? 'Hentikan tes lagu' : 'Putar tes lagu'}
                  aria-label={isPlaying ? `Hentikan tes ${track.label}` : `Putar tes ${track.label}`}
                  style={{ ...iconBtn, background: isPlaying ? '#E3E8DC' : '#fff', color: isPlaying ? SAGE : INK }}
                >
                  <AdminIcon name={isPlaying ? 'stop' : 'play'} size={15} />
                </button>
                {!active && (
                  <button type="button" onClick={() => onSelect(track.value, track.title)} style={{ ...pill, minHeight: 36, padding: '6px 12px' }}>
                    Gunakan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteBuiltin(track.value, track.label)}
                  title="Hapus lagu bawaan dari daftar"
                  aria-label={`Hapus lagu bawaan ${track.label}`}
                  style={dangerIconBtn}
                >
                  <AdminIcon name="trash" size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AssetsTab({ assets, onSet }: { assets: Record<string, string>; onSet: (slot: string, url: string) => void }) {
  const custom = Object.keys(assets).length;
  const [pickFor, setPickFor] = useState<SlotDef | null>(null);
  return (
    <div style={{ display: 'grid', gap: 22 }}>
      <div style={{ padding: '16px 18px', background: '#F5E7D8', border: '1px solid rgba(169,50,39,.2)', borderRadius: 14, font: "300 12.5px/1.75 'Archivo', system-ui, sans-serif", textWrap: 'pretty' } as CSSProperties}>
        Pilih <b style={{ fontWeight: 600 }}>Koleksi</b> untuk memakai ornamen bawaan, atau tarik file gambar ke kotak (klik untuk memilih dari perangkat). PNG dengan latar transparan paling cocok untuk ornamen. Ornamen sudut cukup diatur sekali — undangan mencerminkannya ke keempat sudut.
        <div style={{ marginTop: 8, fontWeight: 500, color: uploadMode === 'local' ? RED : SAGE }}>{UPLOAD_NOTE[uploadMode]}</div>
        {custom > 0 && <div style={{ marginTop: 8, opacity: .8 }}>{custom} posisi memakai gambar sendiri.</div>}
      </div>
      {SLOTS.map(g => (
        <div key={g.group} style={{ ...card, padding: 22 }}>
          <GroupHead title={g.group} hint={g.items.length + ' slot'} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(132px,1fr))', gap: 14, marginTop: 12 }}>
            {g.items.map(it => <SlotCard key={it.slot} def={it} url={assets[it.slot] || ''} onSet={url => onSet(it.slot, url)} onPick={() => setPickFor(it)} />)}
          </div>
        </div>
      ))}
      {pickFor && (
        <LibraryPicker def={pickFor} current={assets[pickFor.slot] || SLOT_SRC[pickFor.slot] || ''}
          onPick={src => { onSet(pickFor.slot, src === SLOT_SRC[pickFor.slot] ? '' : src); setPickFor(null); }}
          onClose={() => setPickFor(null)} />
      )}
    </div>
  );
}

function LibraryPicker({ def, current, onPick, onClose }: { def: SlotDef; current: string; onPick: (src: string) => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={'Koleksi untuk ' + def.label} style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'grid', placeItems: 'center', padding: 18 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(33,36,28,.5)' }} />
      <div style={{ position: 'relative', boxSizing: 'border-box', width: '100%', maxWidth: 760, maxHeight: '86vh', overflowY: 'auto', background: PAPER, borderRadius: 20, padding: '22px 22px 26px', boxShadow: '0 30px 80px rgba(33,36,28,.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={label}>Koleksi ornamen</div>
            <div style={{ marginTop: 6, fontFamily: "'Bodoni Moda', serif", fontSize: 22 }}>{def.label}</div>
          </div>
          <button type="button" onClick={onClose} title="Tutup" aria-label="Tutup" style={roundIconBtn}>
            <AdminIcon name="close" size={16} />
          </button>
        </div>
        {LIBRARY.map(g => (
          <div key={g.group} style={{ marginTop: 18 }}>
            <div style={{ ...label, marginBottom: 10 }}>{g.group}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 10 }}>
              {g.items.map(it => {
                const on = it.src === current;
                return (
                  <button key={it.src} type="button" onClick={() => onPick(it.src)} title={it.label}
                    style={{ display: 'grid', gap: 6, padding: 8, background: '#4A5343', border: on ? '2px solid ' + RED : '2px solid transparent', borderRadius: 12, cursor: 'pointer' }}>
                    <img src={it.src} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '1', objectFit: 'contain' }} />
                    <span style={{ font: "500 10px/1.2 'Archivo', system-ui, sans-serif", letterSpacing: '.08em', textTransform: 'uppercase', color: PAPER }}>{on ? '✓ ' : ''}{it.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlotCard({ def, url, onSet, onPick }: { def: SlotDef; url: string; onSet: (url: string) => void; onPick: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const src = url || SLOT_SRC[def.slot] || '';
  const kindLabel = { orn: 'Ornamen', photo: 'Foto', petal: 'Kelopak', illustration: 'Ilustrasi' }[def.kind];

  const take = async (file?: File | null) => {
    if (!file) return;
    setErr(''); setBusy(true);
    try { onSet(await uploadAsset(file, def.kind)); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files?.[0]); };

  return (
    <div style={{ display: 'grid', gap: 7, alignContent: 'start' }}>
      <button type="button" onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
        title={'Ganti: ' + def.label}
        style={{ position: 'relative', aspectRatio: def.ratio, padding: 0, background: def.kind === 'photo' ? '#E6E2D6' : '#FFFFFF', border: over ? '2px dashed ' + RED : '1px solid rgba(47,44,38,.12)', borderRadius: 12, overflow: 'hidden', cursor: 'pointer' }}>
        {src
          ? <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: def.kind === 'photo' ? 'cover' : 'contain', padding: def.kind === 'photo' ? 0 : 8, boxSizing: 'border-box' }} />
          : <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 10, font: "300 10.5px/1.4 'Archivo', system-ui, sans-serif", color: 'rgba(47,44,38,.5)', textAlign: 'center' }}>+ {def.label}</span>}
        {busy && <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(251,248,240,.8)', font: "500 10px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.12em', textTransform: 'uppercase' }}>Mengunggah…</span>}
        {url && !busy && <span style={{ position: 'absolute', top: 6, left: 6, padding: '4px 7px', background: SAGE, color: PAPER, borderRadius: 999, font: "500 10px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.08em', textTransform: 'uppercase' }}>Kustom</span>}
      </button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      <div style={{ font: "300 11px/1.4 'Archivo', system-ui, sans-serif", opacity: .75, textWrap: 'pretty' } as CSSProperties}>{def.label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ font: "400 10px/1 'Archivo', system-ui, sans-serif", letterSpacing: '.09em', textTransform: 'uppercase', opacity: .5, marginRight: 'auto' }}>{kindLabel}</span>
        {def.kind !== 'photo' && def.kind !== 'illustration' && <button type="button" onClick={onPick} style={linkBtn}>Koleksi</button>}
        {url && (
          <button
            type="button"
            onClick={() => onSet('')}
            title={def.kind === 'photo' ? 'Hapus foto kustom' : 'Kembalikan ke ornamen bawaan'}
            aria-label={def.kind === 'photo' ? `Hapus ${def.label}` : `Reset ${def.label} ke bawaan`}
            style={{ ...dangerIconBtn, width: 32, height: 32, borderRadius: 8 }}
          >
            <AdminIcon name={def.kind === 'photo' ? 'trash' : 'undo'} size={14} />
          </button>
        )}
      </div>
      {err && <div style={{ font: "300 10.5px/1.4 'Archivo', system-ui, sans-serif", color: RED }}>{err}</div>}
    </div>
  );
}

function useNarrow(px: number) {
  const q = useMemo(() => window.matchMedia('(max-width: ' + px + 'px)'), [px]);
  const [narrow, setNarrow] = useState(q.matches);
  useEffect(() => {
    const on = () => setNarrow(q.matches);
    if (q.addEventListener) {
      q.addEventListener('change', on);
      return () => q.removeEventListener('change', on);
    }
    q.addListener(on);
    return () => q.removeListener(on);
  }, [q]);
  return narrow;
}
