import { Link, useLocation } from 'react-router-dom';
import { AdminIcon } from './AdminIcons';

export type AdminRole = 'admin' | 'usher';

const NAV_ITEMS: { to: string; label: string; icon: 'dashboard' | 'studio' | 'checkin'; usherAllowed?: boolean }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/studio', label: 'Studio', icon: 'studio' },
  { to: '/checkin', label: 'Scanner Check-in', icon: 'checkin', usherAllowed: true }
];

export function AdminNav({ role = 'admin', onLogout }: { role?: AdminRole; onLogout: () => void }) {
  const { pathname } = useLocation();
  const visibleItems = role === 'usher' ? NAV_ITEMS.filter(item => item.usherAllowed) : NAV_ITEMS;

  return (
    <header className="admin-topbar">
      <nav className="admin-topbar-inner" aria-label="Navigasi halaman pengelola">
        <div className="admin-nav-group">
          {visibleItems.map(item => {
            const active = pathname === item.to || pathname.startsWith(item.to + '/');
            return (
              <Link
                key={item.to}
                to={item.to}
                className="admin-nav-link"
                aria-current={active ? 'page' : undefined}
              >
                <AdminIcon name={item.icon} size={15} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        <div className="admin-nav-actions">
          {role === 'admin' && (
            <a
              href="/?preview=1"
              target="_blank"
              rel="noreferrer"
              className="admin-nav-btn"
              title="Buka pratinjau undangan di tab baru"
              aria-label="Buka pratinjau undangan"
            >
              <AdminIcon name="external" size={15} />
              <span className="admin-nav-preview-label">Preview</span>
            </a>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="admin-nav-btn is-icon is-danger"
            title={role === 'usher' ? 'Keluar dari sesi petugas' : 'Keluar dari sesi admin'}
            aria-label={role === 'usher' ? 'Keluar dari sesi petugas' : 'Keluar dari sesi admin'}
          >
            <AdminIcon name="logout" size={15} />
          </button>
        </div>
      </nav>
    </header>
  );
}
