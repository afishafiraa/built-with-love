import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AdminNav } from './AdminNav';
import type { AdminRole } from './AdminNav';

type State = 'checking' | 'locked' | 'ready';

// Preserve verified status across SPA route switches (/dashboard <-> /studio <-> /checkin)
// so switching pages does not flash a loading screen, while still verifying in background.
let verifiedRoleInMemory: AdminRole | null = null;

function csrfCookie() {
  try {
    const value = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith('wedding_csrf='));
    return value ? decodeURIComponent(value.slice('wedding_csrf='.length)) : '';
  } catch { return ''; }
}

/**
 * Server-verified session gate & unified top navigation shell shared by
 * Dashboard, Studio and Check-in so the top navbar maintains the exact same
 * stack position, height, and max-width container across all admin routes.
 */
export default function AdminGate({
  title,
  viewportLocked = false,
  allowUsher = false,
  children
}: {
  title: string;
  viewportLocked?: boolean;
  allowUsher?: boolean;
  children: ReactNode;
}) {
  const [state, setState] = useState<State>(() => verifiedRoleInMemory ? 'ready' : 'checking');
  const [role, setRole] = useState<AdminRole>(() => verifiedRoleInMemory || 'admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const logout = useCallback(async () => {
    await fetch('/api/auth', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfCookie() },
      body: JSON.stringify({ action: 'logout' })
    }).catch(() => {});
    verifiedRoleInMemory = null;
    setState('locked');
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth', { credentials: 'same-origin', cache: 'no-store' })
      .then(response => response.json())
      .then(json => {
        if (!active) return;
        const ok = Boolean(json?.data?.authenticated);
        const nextRole: AdminRole = json?.data?.role === 'usher' ? 'usher' : 'admin';
        verifiedRoleInMemory = ok ? nextRole : null;
        if (ok) setRole(nextRole);
        setState(ok ? 'ready' : 'locked');
      })
      .catch(() => {
        if (!active) return;
        verifiedRoleInMemory = null;
        setState('locked');
        setError('Server login belum dapat dihubungi.');
      });
    const lock = () => { verifiedRoleInMemory = null; setState('locked'); };
    window.addEventListener('wedding-auth-required', lock);
    return () => {
      active = false;
      window.removeEventListener('wedding-auth-required', lock);
    };
  }, []);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', password })
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || 'Gagal masuk.');
      const nextRole: AdminRole = json?.data?.role === 'usher' ? 'usher' : 'admin';
      verifiedRoleInMemory = nextRole;
      setRole(nextRole);
      setPassword('');
      setState('ready');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Gagal masuk.'); }
    finally { setBusy(false); }
  };

  if (state === 'ready') {
    const blockedForUsher = role === 'usher' && !allowUsher;
    return (
      <div className={'admin-shell' + (viewportLocked ? ' is-locked' : '')}>
        <AdminNav role={role} onLogout={() => { void logout(); }} />
        <div className="admin-shell-body">
          {blockedForUsher ? (
            <div style={{ flex: 1, display: 'grid', placeItems: 'center', background: '#EDEADF', padding: 24, fontFamily: "'Archivo', system-ui, sans-serif", color: '#2F2C26' }}>
              <div style={{ display: 'grid', gap: 12, padding: 28, background: '#FBF8F0', border: '1px solid rgba(47,44,38,.1)', borderRadius: 18, width: '100%', maxWidth: 360, boxSizing: 'border-box', textAlign: 'center' }}>
                <div style={{ font: "600 10.5px/1 'Archivo'", letterSpacing: '.2em', textTransform: 'uppercase', color: '#A93227' }}>Akses Terbatas</div>
                <div style={{ fontFamily: "'Bodoni Moda', serif", fontSize: 24 }}>Sesi Petugas Check-in</div>
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, opacity: .78 }}>
                  Sesi ini khusus untuk meja penerima tamu dan tidak memiliki akses ke {title}.
                </p>
                <Link to="/checkin" style={{ display: 'grid', placeItems: 'center', minHeight: 42, padding: '11px 16px', background: '#2F2C26', color: '#FBF8F0', borderRadius: 10, textDecoration: 'none', font: "500 11px/1 'Archivo'", letterSpacing: '.14em', textTransform: 'uppercase' }}>
                  Buka Scanner Check-in
                </Link>
                <button type="button" onClick={() => { void logout(); }} style={{ minHeight: 40, padding: '10px 14px', background: 'transparent', color: '#2F2C26', border: '1px solid rgba(47,44,38,.2)', borderRadius: 10, cursor: 'pointer', font: "500 11px/1 'Archivo'" }}>
                  Keluar & masuk sebagai Admin
                </button>
              </div>
            </div>
          ) : children}
        </div>
      </div>
    );
  }

  return (
    <div className="app-min-screen" style={{ display: 'grid', placeItems: 'center', background: '#EDEADF', fontFamily: "'Archivo', system-ui, sans-serif", color: '#2F2C26', padding: 20 }}>
      {state === 'checking' ? <div role="status">Memeriksa sesi aman…</div> : (
        <form onSubmit={login} style={{ display: 'grid', gap: 10, padding: 28, background: '#FBF8F0', border: '1px solid rgba(47,44,38,.1)', borderRadius: 18, width: '100%', maxWidth: 320, boxSizing: 'border-box' }}>
          <div style={{ font: "600 11px/1 'Archivo'", letterSpacing: '.2em', textTransform: 'uppercase', color: '#A93227' }}>{title}</div>
          <div style={{ fontFamily: "'Bodoni Moda', serif", fontSize: 26, marginBottom: 6 }}>Masuk aman</div>
          <input value={password} onChange={event => { setPassword(event.target.value); setError(''); }} type="password" placeholder={allowUsher ? 'Password petugas atau admin' : 'Password admin'} autoComplete="current-password" autoFocus maxLength={256}
            style={{ minHeight: 44, boxSizing: 'border-box', padding: 12, border: '1px solid ' + (error ? '#A93227' : 'rgba(47,44,38,.2)'), borderRadius: 10, font: "300 16px 'Archivo'" }} />
          {error && <div role="alert" style={{ font: "300 11.5px/1.4 'Archivo'", color: '#A93227' }}>{error}</div>}
          <button disabled={busy || !password} style={{ minHeight: 44, padding: 13, background: '#2F2C26', color: '#FBF8F0', border: 0, borderRadius: 10, cursor: busy ? 'default' : 'pointer', opacity: busy || !password ? .55 : 1, font: "500 10.5px/1 'Archivo'", letterSpacing: '.16em', textTransform: 'uppercase' }}>
            {busy ? 'Memeriksa…' : 'Masuk'}
          </button>
          <div style={{ marginTop: 3, fontSize: 10.5, lineHeight: 1.5, opacity: .55 }}>Sesi tersimpan di cookie HttpOnly dan berakhir otomatis setelah 8 jam.</div>
        </form>
      )}
    </div>
  );
}
