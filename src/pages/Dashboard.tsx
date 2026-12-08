import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { api, backendReady } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import { checkInQrUrl } from '../lib/checkin-qr';
import {
  DEFAULT_GUEST_INVITED,
  GUEST_SIDES,
  PAGE_SIZES,
  filterGuests
} from '../lib/dashboard-guests';
import type { GuestSideFilter, GuestStatusFilter } from '../lib/dashboard-guests';
import { guestLink, slug } from '../lib/guest';
import { encodeInviteRef } from '../../shared/invite-ref.mjs';
import { copyText } from '../lib/clipboard';
import { isValidWaNumber, waInviteText, waLink, waNumber, waReminderText, whatsAppTarget } from '../lib/whatsapp';
import { loadCached } from '../lib/config';
import { mergeConfig } from '../config/invitation';
import AdminGate from '../components/AdminGate';
import { AdminIcon } from '../components/AdminIcons';
import type { Guest, Lang, WeddingConfig, Wish } from '../types';

const ink = '#2F2C26', sage = '#4A5343', red = '#A93227', paper = '#FBF8F0';

const btn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  minHeight: 40,
  padding: '9px 15px',
  background: 'transparent',
  border: '1px solid rgba(47,44,38,.22)',
  borderRadius: 999,
  font: '600 10.5px/1 system-ui',
  letterSpacing: '.1em',
  textTransform: 'uppercase',
  cursor: 'pointer',
  color: ink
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
  color: ink,
  cursor: 'pointer'
};

const dangerIconBtn: CSSProperties = {
  ...iconBtn,
  borderColor: 'rgba(169,50,39,.3)',
  color: red,
  background: '#FFFDFC'
};

const roundIconBtn: CSSProperties = {
  ...iconBtn,
  borderRadius: '50%',
  width: 40,
  height: 40,
  background: paper
};

const cardBox: CSSProperties = {
  background: paper,
  border: '1px solid rgba(47,44,38,.11)',
  borderRadius: 18,
  padding: 20
};

const fieldLabel: CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '.08em',
  textTransform: 'uppercase',
  opacity: .68,
  marginBottom: 6
};

const fieldInput: CSSProperties = {
  boxSizing: 'border-box',
  width: '100%',
  minHeight: 42,
  padding: '10px 12px',
  border: '1px solid rgba(47,44,38,.2)',
  borderRadius: 9,
  background: '#fff',
  color: ink,
  font: 'inherit',
  fontSize: 14
};

const th: CSSProperties = { padding: '8px 8px', fontWeight: 600 };
const td: CSSProperties = { padding: '11px 8px', verticalAlign: 'middle' };

export default function Dashboard() {
  return <AdminGate title="Dashboard"><DashboardInner /></AdminGate>;
}

function DashboardInner() {
  const [cfg, setCfg] = useState<WeddingConfig>(loadCached);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [tab, setTab] = useState<'guests' | 'wishes'>('guests');
  const [qrFor, setQrFor] = useState<Guest | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function refresh() {
    if (!backendReady) return;
    setBusy(true);
    try {
      const data = await api.dashboardData();
      setGuests(data.guests);
      setWishes(data.wishes);
      if (data.config) setCfg(mergeConfig(data.config));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

  const stats = useMemo(() => {
    const yes = guests.filter(g => g.rsvp === 'yes');
    return {
      invited: guests.length,
      opened: guests.filter(g => g.opened).length,
      yes: yes.length,
      no: guests.filter(g => g.rsvp === 'no').length,
      seats: yes.reduce((s, g) => s + (Number(g.guests) || 0), 0),
      checked: guests.filter(g => g.checkedInAt).length
    };
  }, [guests]);

  const cards: [string, number][] = [
    ['Diundang', stats.invited], ['Dibuka', stats.opened], ['Hadir', stats.yes],
    ['Tidak hadir', stats.no], ['Total kursi', stats.seats], ['Check-in', stats.checked]
  ];

  return (
    <div className="admin-page-container" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Tamu &amp; ucapan</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={refresh}
              disabled={busy}
              title={busy ? 'Memuat data…' : 'Muat ulang data'}
              aria-label={busy ? 'Memuat data' : 'Muat ulang data'}
              style={{ ...roundIconBtn, opacity: busy ? .55 : 1 }}
            >
              <AdminIcon name="refresh" size={17} />
            </button>
          </div>
        </header>

        {!backendReady && (
          <Notice tone={sage} title="Mode demo aktif">
            Backend sengaja dimatikan melalui <code>VITE_DEMO_MODE=true</code>. Jalankan lewat
            Vercel Preview atau <code>npm run dev:full</code> dengan server environment lengkap untuk mengelola data asli.
          </Notice>
        )}
        {backendReady && err && (
          <Notice tone={red} title="Gagal memuat data">
            {err}
          </Notice>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 10, margin: '20px 0' }}>
          {cards.map(([label, value]) => (
            <div key={label} style={{ padding: '15px 16px', background: paper, borderRadius: 14, border: '1px solid rgba(47,44,38,.1)' }}>
              <div style={{ fontSize: 27, fontWeight: 600 }}>{value}</div>
              <div style={{ marginTop: 4, font: '600 10px/1 system-ui', letterSpacing: '.12em', textTransform: 'uppercase', opacity: .6 }}>{label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTab('guests')} style={{ ...btn, background: tab === 'guests' ? ink : 'transparent', color: tab === 'guests' ? paper : ink }}>
            Daftar tamu ({guests.length})
          </button>
          <button type="button" onClick={() => setTab('wishes')} style={{ ...btn, background: tab === 'wishes' ? ink : 'transparent', color: tab === 'wishes' ? paper : ink }}>
            Ucapan ({wishes.length} · {wishes.filter(w => w.status === 'hidden').length} disembunyikan)
          </button>
        </div>

        {tab === 'guests'
          ? <GuestManagementSections guests={guests} cfg={cfg} onQr={setQrFor} onSaved={refresh} />
          : <WishList wishes={wishes}
              onModerate={async (id, s) => { await api.moderateWish(id, s); await refresh(); }}
              onDelete={async id => { const removed = await api.deleteWish(id); if (removed) await refresh(); return removed; }} />}

        {qrFor && (
          <div onClick={() => setQrFor(null)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(33,36,28,.64)', display: 'grid', placeItems: 'center', zIndex: 50, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ position: 'relative', background: paper, padding: '28px 26px 24px', borderRadius: 18, textAlign: 'center', minWidth: 270 }}>
              <button
                type="button"
                onClick={() => setQrFor(null)}
                title="Tutup QR"
                aria-label="Tutup QR"
                style={{ ...roundIconBtn, position: 'absolute', top: 12, right: 12, width: 34, height: 34 }}
              >
                <AdminIcon name="close" size={15} />
              </button>
              <QRCodeCanvas value={checkInQrUrl(location.origin, qrFor.inviteToken, qrFor.id)} size={220} marginSize={2} />
              <div style={{ marginTop: 12, fontWeight: 600 }}>{qrFor.name}</div>
              {qrFor.category && <div style={{ marginTop: 4 }}><SidePill category={qrFor.category} /></div>}
              <div style={{ marginTop: 6, fontSize: 12, opacity: .6 }}>Tunjukkan di meja penerima tamu</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Notice({ tone, title, children }: { tone: string; title: string; children: ReactNode }) {
  return (
    <div style={{ margin: '18px 0 0', padding: '14px 16px', background: paper, border: '1px solid ' + tone + '55', borderLeft: '3px solid ' + tone, borderRadius: 12 }}>
      <div style={{ font: '600 10px/1 system-ui', letterSpacing: '.16em', textTransform: 'uppercase', color: tone }}>{title}</div>
      <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.7, opacity: .82 }}>{children}</div>
    </div>
  );
}

function SidePill({ category }: { category?: string }) {
  if (!category) return <span style={{ opacity: .45 }}>-</span>;
  const isCpp = category === 'Pihak CPP';
  const isCpw = category === 'Pihak CPW';
  return (
    <span style={{
      display: 'inline-block',
      padding: '3px 9px',
      borderRadius: 999,
      fontSize: 11,
      fontWeight: 600,
      whiteSpace: 'nowrap',
      background: isCpp ? '#E4ECE8' : isCpw ? '#F3E4E1' : '#EAE6DA',
      color: isCpp ? '#2F5241' : isCpw ? '#823B32' : ink
    }}>
      {category}
    </span>
  );
}

function StickyGuestPagination({ page, pages, pageSize, startIndex, shownCount, totalCount, onPage, onPageSize }: {
  page: number;
  pages: number;
  pageSize: number;
  startIndex: number;
  shownCount: number;
  totalCount: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  return (
    <nav
      aria-label="Halaman daftar tamu"
      style={{
        position: 'sticky',
        bottom: 12,
        zIndex: 15,
        marginTop: 16,
        padding: '10px 16px',
        borderRadius: 999,
        background: 'rgba(251, 248, 240, .95)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        border: '1px solid rgba(47, 44, 38, .2)',
        boxShadow: '0 10px 28px rgba(47, 44, 38, .14)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <span>Baris</span>
          <select
            value={pageSize}
            onChange={event => onPageSize(Number(event.target.value))}
            aria-label="Jumlah tamu per halaman"
            style={{ minHeight: 36, padding: '5px 10px', border: '1px solid rgba(47,44,38,.22)', borderRadius: 8, background: '#fff', color: ink, font: 'inherit' }}
          >
            {PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <span style={{ color: '#5D5B52' }}>
          · <strong>{totalCount ? `${startIndex}–${startIndex + shownCount - 1}` : '0'}</strong> dari <strong>{totalCount}</strong> tamu
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          aria-label="Halaman tamu sebelumnya"
          title="Halaman sebelumnya"
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
          style={{ ...roundIconBtn, width: 36, height: 36, background: '#fff', opacity: page === 0 ? .35 : 1 }}
        >
          <AdminIcon name="chevron-left" size={16} />
        </button>
        <span style={{ fontSize: 12.5, fontWeight: 600, minWidth: 52, textAlign: 'center' }}>
          {page + 1} / {pages}
        </span>
        <button
          type="button"
          aria-label="Halaman tamu berikutnya"
          title="Halaman berikutnya"
          disabled={page >= pages - 1}
          onClick={() => onPage(page + 1)}
          style={{ ...roundIconBtn, width: 36, height: 36, background: '#fff', opacity: page >= pages - 1 ? .35 : 1 }}
        >
          <AdminIcon name="chevron-right" size={16} />
        </button>
      </div>
    </nav>
  );
}

function GuestManagementSections({ guests, cfg, onQr, onSaved }: {
  guests: Guest[];
  cfg: WeddingConfig;
  onQr: (g: Guest) => void;
  onSaved: () => void | Promise<void>;
}) {
  // Section 1: Add Guest state
  const [formExpanded, setFormExpanded] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState<string>('');
  const [showWeddingGift, setShowWeddingGift] = useState(true);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState('');
  const [addSuccess, setAddSuccess] = useState('');

  // Section 2: List, Filter, Edit, Delete, & WA Queue state
  const [editing, setEditing] = useState<Guest | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editShowWeddingGift, setEditShowWeddingGift] = useState(true);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  const [copiedGuest, setCopiedGuest] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const [waQueue, setWaQueue] = useState<Guest[]>([]);
  const [waIndex, setWaIndex] = useState(0);
  const [waOpened, setWaOpened] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const [waError, setWaError] = useState('');
  const [waNotice, setWaNotice] = useState('');
  const [waCopiedText, setWaCopiedText] = useState('');
  const [waLang, setWaLang] = useState<Lang>('id');
  const [waKind, setWaKind] = useState<'invite' | 'reminder'>('invite');

  const [query, setQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<GuestSideFilter>('all');
  const [statusFilter, setStatusFilter] = useState<GuestStatusFilter>('all');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(30);

  const hasValidPhone = (g: Guest) => isValidWaNumber(g.phone);
  const hasInviteLink = (g: Guest) => /^\d{8}$/.test(g.inviteToken);
  const pendingWa = useMemo(() => guests.filter(g => hasValidPhone(g) && hasInviteLink(g) && !g.waSentAt), [guests]);
  const cppCount = useMemo(() => guests.filter(g => g.category === 'Pihak CPP').length, [guests]);
  const cpwCount = useMemo(() => guests.filter(g => g.category === 'Pihak CPW').length, [guests]);

  const currentWa = waQueue[waIndex] || null;
  const currentWaText = currentWa
    ? (waKind === 'reminder'
      ? waReminderText(currentWa.name, guestLink(location.origin, currentWa.name, currentWa.inviteToken), cfg, waLang)
      : waInviteText(currentWa.name, guestLink(location.origin, currentWa.name, currentWa.inviteToken), cfg, waLang))
    : '';

  const visibleGuests = useMemo(
    () => filterGuests(guests, { query, side: sideFilter, status: statusFilter }),
    [guests, query, sideFilter, statusFilter]
  );

  const pages = Math.max(1, Math.ceil(visibleGuests.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const pageGuests = visibleGuests.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  useEffect(() => { setPage(value => Math.min(value, pages - 1)); }, [pages]);

  // Clicking pagination or changing page size intentionally preserves current viewport scroll position.
  const changePage = (next: number) => setPage(next);
  const changePageSize = (size: number) => { setPageSize(size); setPage(0); };

  const statusFilters: [GuestStatusFilter, string][] = [
    ['all', 'Semua'],
    ['has-rsvp', 'Sudah RSVP'],
    ['pending-rsvp', 'Belum RSVP'],
    ['sent-pending-rsvp', 'Terkirim · Belum RSVP'],
    ['attending', 'Hadir'],
    ['not-attending', 'Tidak hadir'],
    ['pending-sent', 'Belum dikirim'],
    ['sent', 'Sudah dikirim'],
    ['checked-in', 'Check-in']
  ];

  const startWaQueue = (items: Guest[]) => {
    if (!items.length) return;
    const defaultReminder = statusFilter === 'sent-pending-rsvp'
      || (items.length === 1 && !!items[0].waSentAt && items[0].rsvp !== 'yes' && items[0].rsvp !== 'no');
    setWaKind(defaultReminder ? 'reminder' : 'invite');
    setWaQueue(items);
    setWaIndex(0);
    setWaOpened(false);
    setWaError('');
    setWaNotice('');
    setWaCopiedText('');
  };

  const advanceWa = () => {
    if (waIndex + 1 >= waQueue.length) {
      setWaQueue([]);
      setWaIndex(0);
      setWaNotice(waQueue.length > 1 ? 'Antrean selesai. Status pengiriman hanya diperbarui untuk pesan yang dikonfirmasi.' : '');
    } else {
      setWaIndex(i => i + 1);
      setWaOpened(false);
      setWaError('');
    }
  };

  const confirmWaSent = async () => {
    if (!currentWa || !waOpened) return;
    setWaBusy(true);
    setWaError('');
    try {
      await api.markGuestWaSent(currentWa.id);
      await onSaved();
      advanceWa();
    } catch (e) {
      setWaError(e instanceof Error ? e.message : 'Gagal menyimpan status pengiriman');
    } finally { setWaBusy(false); }
  };

  const setInvitationSent = async (guest: Guest, sent: boolean) => {
    setWaBusy(true);
    setWaError('');
    try { await api.markGuestWaSent(guest.id, sent); await onSaved(); }
    catch (e) { setWaError(e instanceof Error ? e.message : 'Gagal menyimpan status pengiriman undangan'); }
    finally { setWaBusy(false); }
  };

  const removeGuest = async (guest: Guest) => {
    const confirmed = window.confirm(
      `Hapus ${guest.name} dari daftar tamu?\n\nData RSVP, jumlah kursi, dan status check-in tamu ini juga akan terhapus.`
    );
    if (!confirmed) return;
    setDeleting(guest.id);
    setDeleteError('');
    try {
      const removed = await api.deleteGuest(guest.id);
      if (!removed) throw new Error('Tamu tidak ditemukan. Muat ulang daftar dan coba lagi.');
      await onSaved();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Gagal menghapus tamu');
    } finally {
      setDeleting(null);
    }
  };

  const startEdit = (guest: Guest) => {
    setEditing(guest);
    setEditName(guest.name);
    setEditPhone(guest.phone || '');
    setEditCategory(guest.category || '');
    setEditShowWeddingGift(guest.showWeddingGift !== false);
    setEditError('');
  };

  const saveEdit = async () => {
    if (!editing || !editName.trim()) {
      setEditError('Nama tamu tidak boleh kosong.');
      return;
    }
    setEditBusy(true);
    setEditError('');
    try {
      await api.upsertGuest({
        id: editing.id,
        name: editName.trim(),
        phone: editPhone.trim(),
        category: editCategory,
        showWeddingGift: editShowWeddingGift
      });
      await onSaved();
      setEditing(null);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Gagal menyimpan perubahan tamu');
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section aria-labelledby="section-add-guest" style={{ ...cardBox, borderLeft: '4px solid ' + sage }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 id="section-add-guest" style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>Tambah Tamu Baru</h2>
          <button
            type="button"
            onClick={() => setFormExpanded(v => !v)}
            title={formExpanded ? 'Sembunyikan form tambah tamu' : 'Buka form tambah tamu'}
            aria-label={formExpanded ? 'Sembunyikan form tambah tamu' : 'Buka form tambah tamu'}
            aria-expanded={formExpanded}
            style={{ ...roundIconBtn, background: '#fff', width: 36, height: 36 }}
          >
            <AdminIcon name={formExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
          </button>
        </div>

        {formExpanded && (
          <form onSubmit={async e => {
            e.preventDefault();
            const cleanName = name.trim();
            if (!cleanName || addBusy) return;
            const base = slug(cleanName) || 'tamu';
            const used = new Set(guests.map(g => g.id.toLowerCase()));
            let id = base;
            let suffix = 2;
            while (used.has(id.toLowerCase())) id = base + '-' + suffix++;
            setAddBusy(true);
            setAddError('');
            setAddSuccess('');
            try {
              await api.upsertGuest({
                id,
                name: cleanName,
                phone: phone.trim(),
                category,
                invited: DEFAULT_GUEST_INVITED,
                showWeddingGift
              });
              setName('');
              setPhone('');
              setShowWeddingGift(true);
              setAddSuccess(`${cleanName} berhasil ditambahkan.`);
              window.setTimeout(() => setAddSuccess(''), 3500);
              await onSaved();
            } catch (error) {
              setAddError(error instanceof Error ? error.message : 'Gagal menambah tamu');
            } finally {
              setAddBusy(false);
            }
          }} style={{ marginTop: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              <div>
                <label htmlFor="add-guest-name" style={fieldLabel}>Nama tamu *</label>
                <input id="add-guest-name" value={name} onChange={e => setName(e.target.value)} placeholder="Contoh: Bpk. Rahmat & Ibu Sari" maxLength={80} autoComplete="name" style={fieldInput} />
              </div>
              <div>
                <label htmlFor="add-guest-phone" style={fieldLabel}>Nomor WhatsApp (opsional)</label>
                <input id="add-guest-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0812xxxx / +62..." inputMode="tel" autoComplete="tel" maxLength={24} style={fieldInput} />
              </div>
              <div>
                <label htmlFor="add-guest-side" style={fieldLabel}>Kategori pihak (opsional)</label>
                <select id="add-guest-side" value={category} onChange={e => setCategory(e.target.value)} disabled={addBusy} style={fieldInput}>
                  <option value="">— Pilih Pihak —</option>
                  {GUEST_SIDES.map(side => <option key={side} value={side}>{side}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(47,44,38,.1)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 38, cursor: addBusy ? 'default' : 'pointer', fontSize: 13.5 }}>
                <input type="checkbox" checked={showWeddingGift} onChange={e => setShowWeddingGift(e.target.checked)} disabled={addBusy}
                  style={{ width: 17, height: 17, accentColor: sage, cursor: 'inherit' }} />
                Tampilkan Wedding Gift (Amplop Digital)
              </label>
              <button type="submit" disabled={addBusy || !name.trim()} style={{ ...btn, background: sage, color: paper, borderColor: sage, opacity: addBusy || !name.trim() ? .55 : 1 }}>
                {addBusy ? 'Menambah…' : '+ Tambah tamu'}
              </button>
            </div>

            {addError && <div role="alert" style={{ marginTop: 10, color: red, fontSize: 12 }}>{addError}</div>}
            {addSuccess && <div role="status" style={{ marginTop: 10, color: sage, fontSize: 12, fontWeight: 500 }}>{addSuccess}</div>}
          </form>
        )}
      </section>

      <section aria-labelledby="section-guest-list" style={cardBox}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2 id="section-guest-list" style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>Daftar Tamu Undangan</h2>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              onClick={() => startWaQueue(pendingWa)}
              disabled={!pendingWa.length || waBusy}
              style={{
                ...btn,
                background: pendingWa.length ? sage : 'rgba(74,83,67,.1)',
                color: pendingWa.length ? paper : ink,
                borderColor: pendingWa.length ? sage : 'transparent',
                opacity: !pendingWa.length || waBusy ? .65 : 1
              }}
            >
              <AdminIcon name="message" size={14} />
              <span>{pendingWa.length ? `Antrean WA (${pendingWa.length})` : 'Antrean WA (0)'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadCsv('tamu.csv', guests as unknown as Record<string, unknown>[])}
              title="Export daftar tamu ke CSV"
              aria-label="Export daftar tamu ke CSV"
              style={btn}
            >
              <AdminIcon name="download" size={15} />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {(waError || waNotice) && <div role="status" style={{ marginTop: 12, color: waError ? red : sage, fontSize: 12 }}>{waError || waNotice}</div>}
        {deleteError && <div role="alert" style={{ marginTop: 12, color: red, fontSize: 12 }}>{deleteError}</div>}

        <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
          <label style={{ position: 'relative', display: 'block' }}>
            <span style={{ position: 'absolute', left: 13, top: '50%', marginTop: -9, opacity: .45, pointerEvents: 'none' }} aria-hidden="true">⌕</span>
            <input
              value={query}
              onChange={e => { setQuery(e.target.value); setPage(0); }}
              type="search"
              placeholder="Cari nama, nomor HP, pihak, atau kode Ref…"
              aria-label="Cari tamu"
              style={{ boxSizing: 'border-box', width: '100%', minHeight: 42, padding: '10px 40px 10px 36px', border: '1px solid rgba(47,44,38,.18)', borderRadius: 11, background: '#fff', color: ink, fontSize: 14 }}
            />
            {query && (
              <button
                type="button"
                onClick={() => { setQuery(''); setPage(0); }}
                title="Hapus pencarian"
                aria-label="Hapus pencarian"
                style={{ position: 'absolute', right: 4, top: '50%', marginTop: -17, width: 34, height: 34, border: 0, borderRadius: '50%', background: 'transparent', display: 'grid', placeItems: 'center', cursor: 'pointer', color: ink }}
              >
                <AdminIcon name="close" size={15} />
              </button>
            )}
          </label>

          {/* Filter Row 1: Pihak CPP / CPW */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Filter pihak pengundang">
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', opacity: .55, marginRight: 4 }}>Pihak:</span>
            {([
              ['all', `Semua Pihak (${guests.length})`],
              ['Pihak CPP', `Pihak CPP (${cppCount})`],
              ['Pihak CPW', `Pihak CPW (${cpwCount})`]
            ] as const).map(([key, labelText]) => (
              <button
                key={key}
                type="button"
                onClick={() => { setSideFilter(key); setPage(0); }}
                aria-pressed={sideFilter === key}
                style={{
                  minHeight: 34,
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: '1px solid ' + (sideFilter === key ? sage : 'rgba(47,44,38,.2)'),
                  background: sideFilter === key ? sage : 'transparent',
                  color: sideFilter === key ? paper : ink,
                  fontSize: 11.5,
                  fontWeight: sideFilter === key ? 600 : 400,
                  cursor: 'pointer'
                }}
              >
                {labelText}
              </button>
            ))}
          </div>

          {/* Filter Row 2: Status RSVP & Pengiriman */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Filter status tamu">
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', opacity: .55, marginRight: 4 }}>Status:</span>
            {statusFilters.map(([key, labelText]) => (
              <button
                key={key}
                type="button"
                onClick={() => { setStatusFilter(key); setPage(0); }}
                aria-pressed={statusFilter === key}
                style={{
                  minHeight: 34,
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: '1px solid ' + (statusFilter === key ? ink : 'rgba(47,44,38,.2)'),
                  background: statusFilter === key ? ink : 'transparent',
                  color: statusFilter === key ? paper : ink,
                  fontSize: 11.5,
                  fontWeight: statusFilter === key ? 600 : 400,
                  cursor: 'pointer'
                }}
              >
                {labelText}
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto', marginTop: 14 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', opacity: .58, fontSize: 10, letterSpacing: '.12em', textTransform: 'uppercase' }}>
                <th style={th}>Nama &amp; Ref</th>
                <th style={th}>Pihak</th>
                <th style={th}>No. HP</th>
                <th style={th}>Gift</th>
                <th style={th}>Dibuka</th>
                <th style={th}>RSVP</th>
                <th style={th}>Kursi</th>
                <th style={th}>Check-in</th>
                <th style={th}>Pengiriman</th>
                <th style={th}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {pageGuests.map(g => {
                const link = guestLink(location.origin, g.name, g.inviteToken);
                const refCode = encodeInviteRef(g.inviteToken);
                const isCopied = copiedGuest === g.id;
                return (
                  <tr key={g.id} style={{ borderTop: '1px solid rgba(47,44,38,.1)' }}>
                    <td style={td}>
                      <div style={{ fontWeight: 600 }}>{g.name}</div>
                      <div style={{ fontSize: 11, opacity: .55 }}>{refCode ? 'Ref. ' + refCode : 'Referensi belum tersedia'}</div>
                    </td>
                    <td style={td}><SidePill category={g.category} /></td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{g.phone || '-'}</td>
                    <td style={td}>{g.showWeddingGift !== false ? 'Tampil' : 'Sembunyi'}</td>
                    <td style={td}>{g.opened ? 'Ya' : '-'}</td>
                    <td style={td}>{g.rsvp === 'yes' ? 'Hadir' : g.rsvp === 'no' ? 'Tidak' : '-'}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{g.rsvp === 'yes' ? (g.guests || 1) : '-'}</td>
                    <td style={td}>{g.checkedInAt ? 'Ya' : '-'}</td>
                    <td style={{ ...td, minWidth: 155 }}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!!g.waSentAt}
                        disabled={waBusy}
                        aria-label={`Undangan untuk ${g.name} sudah dikirim`}
                        className="guest-delivery-toggle"
                        onClick={() => { void setInvitationSent(g, !g.waSentAt); }}
                      >
                        <span className="guest-delivery-track" aria-hidden="true"><span className="guest-delivery-thumb" /></span>
                        <span style={{ fontSize: 12 }}>{g.waSentAt ? 'Terkirim' : 'Belum'}</span>
                      </button>
                      {g.waSentAt && <div style={{ marginTop: 2, fontSize: 10, color: '#626057' }}>{new Date(g.waSentAt).toLocaleString('id-ID')}</div>}
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {hasInviteLink(g) && (
                          <button
                            type="button"
                            onClick={() => startWaQueue([g])}
                            title={`Preview & kirim pesan untuk ${g.name}`}
                            aria-label={`Preview pesan untuk ${g.name}`}
                            style={iconBtn}
                          >
                            <AdminIcon name="message" size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!link}
                          onClick={async () => {
                            if (!link) return;
                            if (!await copyText(link)) return;
                            setCopiedGuest(g.id);
                            window.setTimeout(() => setCopiedGuest(current => current === g.id ? null : current), 1600);
                          }}
                          title={isCopied ? 'Link tersalin' : `Salin link undangan ${g.name}`}
                          aria-label={`Salin link undangan ${g.name}`}
                          style={{
                            ...iconBtn,
                            background: isCopied ? '#E3E8DC' : '#fff',
                            borderColor: isCopied ? sage : 'rgba(47,44,38,.18)',
                            color: isCopied ? sage : ink
                          }}
                        >
                          <AdminIcon name={isCopied ? 'check' : 'link'} size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onQr(g)}
                          title={`Lihat QR check-in ${g.name}`}
                          aria-label={`Lihat QR check-in ${g.name}`}
                          style={iconBtn}
                        >
                          <AdminIcon name="qr" size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => startEdit(g)}
                          title={`Edit data ${g.name}`}
                          aria-label={`Edit data ${g.name}`}
                          style={iconBtn}
                        >
                          <AdminIcon name="edit" size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeGuest(g)}
                          disabled={deleting === g.id}
                          title={`Hapus ${g.name}`}
                          aria-label={`Hapus ${g.name}`}
                          style={{ ...dangerIconBtn, opacity: deleting === g.id ? .45 : 1 }}
                        >
                          <AdminIcon name="trash" size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visibleGuests.length && (
                <tr><td colSpan={10} style={{ padding: '28px 12px', textAlign: 'center', opacity: .58 }}>Tidak ada tamu yang cocok dengan pencarian atau filter ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Sticky pagination stays outside overflow-x container so it sticks to viewport anywhere */}
        <StickyGuestPagination
          page={currentPage}
          pages={pages}
          pageSize={pageSize}
          startIndex={visibleGuests.length ? currentPage * pageSize + 1 : 0}
          shownCount={pageGuests.length}
          totalCount={visibleGuests.length}
          onPage={changePage}
          onPageSize={changePageSize}
        />
      </section>

      {/* EDIT GUEST MODAL */}
      {editing && (
        <div onClick={() => { if (!editBusy) setEditing(null); }}
          style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'rgba(33,36,28,.68)', display: 'grid', placeItems: 'center', padding: 20 }}>
          <form onSubmit={e => { e.preventDefault(); void saveEdit(); }} onClick={e => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-labelledby="edit-guest-title"
            style={{ boxSizing: 'border-box', width: '100%', maxWidth: 450, background: paper, borderRadius: 18, padding: 22, boxShadow: '0 24px 80px rgba(0,0,0,.32)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
              <h2 id="edit-guest-title" style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Edit Tamu</h2>
              <button type="button" onClick={() => setEditing(null)} disabled={editBusy} title="Tutup" aria-label="Tutup edit tamu"
                style={{ ...roundIconBtn, width: 38, height: 38, background: '#fff' }}>
                <AdminIcon name="close" size={16} />
              </button>
            </div>
            <label style={{ display: 'block', marginTop: 16, fontSize: 12, fontWeight: 600 }}>
              Nama tamu
              <input autoFocus value={editName} onChange={e => setEditName(e.target.value)} style={{ ...fieldInput, marginTop: 6 }} />
            </label>
            <label style={{ display: 'block', marginTop: 12, fontSize: 12, fontWeight: 600 }}>
              Nomor WhatsApp (opsional)
              <input value={editPhone} onChange={e => setEditPhone(e.target.value)} placeholder="Boleh dikosongkan" inputMode="tel" style={{ ...fieldInput, marginTop: 6 }} />
            </label>
            <label style={{ display: 'block', marginTop: 12, fontSize: 12, fontWeight: 600 }}>
              Kategori pihak
              <select value={editCategory} onChange={e => setEditCategory(e.target.value)} disabled={editBusy} style={{ ...fieldInput, marginTop: 6 }}>
                <option value="">— Tanpa kategori —</option>
                {GUEST_SIDES.map(side => <option key={side} value={side}>{side}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, marginTop: 12, cursor: editBusy ? 'default' : 'pointer', fontSize: 13.5 }}>
              <input type="checkbox" checked={editShowWeddingGift} onChange={e => setEditShowWeddingGift(e.target.checked)} disabled={editBusy}
                aria-describedby="edit-guest-gift-help" style={{ width: 18, height: 18, accentColor: sage, cursor: 'inherit' }} />
              Tampilkan Wedding Gift
            </label>
            <p id="edit-guest-gift-help" style={{ margin: '0 0 8px', fontSize: 12.5, lineHeight: 1.5, opacity: .75 }}>
              Nonaktifkan untuk menyembunyikan section dan tombol hadiah pada undangan tamu ini.
            </p>
            <div style={{ fontSize: 11, lineHeight: 1.5, opacity: .58 }}>
              Link undangan, status pengiriman, dan riwayat RSVP tetap sama saat data diperbarui.
            </div>
            {editError && <div role="alert" style={{ marginTop: 10, color: red, fontSize: 12 }}>{editError}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setEditing(null)} disabled={editBusy} style={{ ...btn, padding: 12 }}>Batal</button>
              <button type="submit" disabled={editBusy || !editName.trim()}
                style={{ ...btn, padding: 12, background: sage, borderColor: sage, color: paper, opacity: editBusy || !editName.trim() ? .55 : 1 }}>
                {editBusy ? 'Menyimpan…' : 'Simpan perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PREVIEW & SEND MESSAGE MODAL */}
      {currentWa && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 45, background: 'rgba(33,36,28,.68)', display: 'grid', placeItems: 'center', padding: 20 }}>
          <div role="dialog" aria-modal="true" aria-label="Preview pesan undangan" style={{ boxSizing: 'border-box', width: '100%', maxWidth: 520, maxHeight: '88vh', overflowY: 'auto', background: paper, borderRadius: 18, padding: 22, boxShadow: '0 24px 80px rgba(0,0,0,.32)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14 }}>
              <div>
                <div style={{ font: '600 10px/1 system-ui', letterSpacing: '.14em', textTransform: 'uppercase', color: sage }}>
                  {waQueue.length > 1 ? `Antrean pesan ${waIndex + 1} dari ${waQueue.length}` : 'Preview pesan undangan'}
                </div>
                <h2 style={{ margin: '7px 0 0', fontSize: 22 }}>{currentWa.name}</h2>
                <div style={{ marginTop: 3, fontSize: 12, lineHeight: 1.5, color: sage }}>
                  {hasValidPhone(currentWa) ? '+' + waNumber(currentWa.phone) : currentWa.phone?.trim() ? 'Nomor WhatsApp belum valid. Isi pesan tetap bisa disalin.' : 'Tanpa nomor WhatsApp. Isi pesan tetap bisa disalin.'}
                </div>
              </div>
              <button type="button" onClick={() => { setWaQueue([]); setWaError(''); }} title="Tutup" aria-label="Tutup preview pesan"
                style={{ ...roundIconBtn, width: 38, height: 38, background: '#fff' }}>
                <AdminIcon name="close" size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
              <div role="group" aria-label="Jenis pesan WhatsApp" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {([['invite', 'Undangan'], ['reminder', 'Pengingat RSVP']] as const).map(([kind, labelText]) => (
                  <button key={kind} type="button" disabled={waBusy} aria-pressed={waKind === kind} onClick={() => {
                    if (kind === waKind) return;
                    setWaKind(kind);
                    setWaOpened(false);
                    setWaCopiedText('');
                    setWaError('');
                  }} style={{ ...btn, minHeight: 34, padding: '6px 12px', background: waKind === kind ? ink : 'transparent', borderColor: waKind === kind ? ink : 'rgba(47,44,38,.2)', color: waKind === kind ? paper : ink }}>{labelText}</button>
                ))}
              </div>
              <div role="group" aria-label="Bahasa pesan undangan" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {([['id', 'ID'], ['en', 'EN']] as const).map(([language, labelText]) => (
                  <button key={language} type="button" disabled={waBusy} aria-pressed={waLang === language} onClick={() => {
                    if (language === waLang) return;
                    setWaLang(language);
                    setWaOpened(false);
                    setWaCopiedText('');
                    setWaError('');
                  }} style={{ ...btn, minHeight: 34, padding: '6px 12px', background: waLang === language ? sage : 'transparent', borderColor: waLang === language ? sage : 'rgba(47,44,38,.2)', color: waLang === language ? paper : ink }}>{labelText}</button>
                ))}
              </div>
            </div>
            <div lang={waLang} aria-label="Isi pesan undangan" style={{ marginTop: 12, padding: 14, maxHeight: 210, overflowY: 'auto', whiteSpace: 'pre-wrap', background: '#F3EFE5', border: '1px solid rgba(47,44,38,.1)', borderRadius: 10, fontSize: 12.5, lineHeight: 1.6 }}>
              {currentWaText}
            </div>
            {(!cfg.dateLabel.trim() || !cfg.akadTime.trim() || !cfg.resepsiTime.trim() || !cfg.venue.trim()) && (
              <div role="alert" style={{ marginTop: 10, padding: 10, background: '#F5E7D8', color: '#714516', borderRadius: 9, fontSize: 12, lineHeight: 1.5 }}>
                Lengkapi tanggal, jam akad, jam resepsi, dan tempat di Studio sebelum mengirim pesan.
              </div>
            )}
            {waError && <div role="alert" style={{ marginTop: 10, color: red, fontSize: 12 }}>{waError}</div>}
            <button type="button" disabled={!hasValidPhone(currentWa)} onClick={() => {
              if (!hasValidPhone(currentWa)) return;
              const target = whatsAppTarget(navigator.userAgent, navigator.maxTouchPoints);
              const popup = window.open(waLink(currentWa.phone || '', currentWaText, target), '_blank');
              if (popup) {
                popup.opener = null;
                setWaOpened(true);
                setWaError('');
              } else {
                setWaOpened(false);
                setWaError('WhatsApp tidak terbuka. Izinkan pop-up untuk situs ini lalu coba lagi.');
              }
            }} style={{ ...btn, width: '100%', marginTop: 14, padding: 13, background: hasValidPhone(currentWa) ? '#317B58' : '#E5E4DC', borderColor: hasValidPhone(currentWa) ? '#317B58' : '#C5C7BB', color: hasValidPhone(currentWa) ? '#fff' : '#56594D', cursor: hasValidPhone(currentWa) ? 'pointer' : 'not-allowed' }}>
              <AdminIcon name="message" size={15} />
              <span>{waOpened ? 'Buka WhatsApp lagi' : 'Buka WhatsApp'}</span>
            </button>
            <button type="button" onClick={async () => {
              if (await copyText(currentWaText)) {
                setWaCopiedText(currentWaText);
                setWaError('');
              } else setWaError('Pesan belum tersalin. Pilih teks preview lalu salin secara manual.');
            }} style={{ ...btn, width: '100%', marginTop: 8 }}>
              <AdminIcon name={waCopiedText === currentWaText ? 'check' : 'copy'} size={15} />
              <span>{waCopiedText === currentWaText ? 'Isi pesan tersalin' : 'Salin isi pesan'}</span>
            </button>
            <div style={{ display: 'grid', gridTemplateColumns: hasValidPhone(currentWa) ? '1fr 1.4fr' : '1fr', gap: 8, marginTop: 12 }}>
              <button type="button" onClick={advanceWa} disabled={waBusy} style={{ ...btn, padding: 12 }}>
                {waQueue.length === 1 ? 'Tutup' : waCopiedText === currentWaText ? 'Tamu berikutnya' : 'Lewati'}
              </button>
              {hasValidPhone(currentWa) && <button type="button" onClick={confirmWaSent} disabled={!waOpened || waBusy}
                style={{ ...btn, padding: 12, background: waOpened ? sage : 'rgba(74,83,67,.12)', borderColor: waOpened ? sage : 'transparent', color: waOpened ? paper : ink }}>
                {waBusy ? 'Menyimpan…' : 'Sudah dikirim & lanjut'}
              </button>}
            </div>
            {hasValidPhone(currentWa) && !waOpened && <div style={{ marginTop: 9, textAlign: 'center', fontSize: 11, color: '#626558' }}>Status pengiriman diperbarui setelah kamu membuka WhatsApp dan mengonfirmasi.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

function WishList({ wishes, onModerate, onDelete }: {
  wishes: Wish[];
  onModerate: (id: string, s: 'approved' | 'hidden') => Promise<void>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [changing, setChanging] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');
  const changeVisibility = async (wish: Wish) => {
    setChanging(wish.id);
    setError('');
    try { await onModerate(wish.id, wish.status === 'hidden' ? 'approved' : 'hidden'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Gagal mengubah visibilitas ucapan.'); }
    finally { setChanging(null); }
  };
  const removeWish = async (wish: Wish) => {
    if (!window.confirm(`Hapus ucapan dari ${wish.name}?\n\nUcapan akan dihapus permanen dan tidak dapat dikembalikan.`)) return;
    setDeleting(wish.id);
    setError('');
    try {
      if (!await onDelete(wish.id)) throw new Error('Ucapan tidak ditemukan. Muat ulang dashboard dan coba lagi.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menghapus ucapan.');
    } finally { setDeleting(null); }
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {error && <div role="alert" style={{ color: red, fontSize: 12 }}>{error}</div>}
      {!wishes.length && (
        <div style={{ ...cardBox, textAlign: 'center', opacity: .6, fontSize: 13 }}>Belum ada ucapan yang masuk.</div>
      )}
      {wishes.map(w => (
        <div key={w.id} style={{ ...cardBox, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>{w.name}</strong>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ padding: '4px 9px', borderRadius: 999, background: w.status === 'hidden' ? '#F5E0DC' : '#E3E8DC', color: w.status === 'hidden' ? red : sage, fontSize: 10.5, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase' }}>
                {w.status === 'hidden' ? 'Disembunyikan' : 'Tampil publik'}
              </span>
              <button
                type="button"
                onClick={() => changeVisibility(w)}
                disabled={changing === w.id || deleting === w.id}
                title={w.status === 'hidden' ? 'Tampilkan kembali ke publik' : 'Sembunyikan dari publik'}
                aria-label={w.status === 'hidden' ? `Tampilkan ucapan ${w.name}` : `Sembunyikan ucapan ${w.name}`}
                style={{
                  ...iconBtn,
                  background: w.status === 'hidden' ? '#E3E8DC' : '#fff',
                  color: w.status === 'hidden' ? sage : ink,
                  opacity: changing === w.id ? .5 : 1
                }}
              >
                <AdminIcon name={w.status === 'hidden' ? 'eye' : 'eye-off'} size={15} />
              </button>
              <button
                type="button"
                onClick={() => removeWish(w)}
                disabled={deleting === w.id || changing === w.id}
                title="Hapus ucapan permanen"
                aria-label={`Hapus permanen ucapan ${w.name}`}
                style={{ ...dangerIconBtn, opacity: deleting === w.id ? .45 : 1 }}
              >
                <AdminIcon name="trash" size={15} />
              </button>
            </div>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 13.5, lineHeight: 1.7, whiteSpace: 'pre-line' }}>{w.text}</p>
        </div>
      ))}
    </div>
  );
}
