import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ChartBarIcon,
  ChatCircleTextIcon,
  ClockCounterClockwiseIcon,
  FlagIcon,
  GearSixIcon,
  IdentificationBadgeIcon,
  ImagesIcon,
  ListIcon,
  MegaphoneSimpleIcon,
  SignOutIcon,
  UserCircleIcon,
  UsersIcon,
  XIcon,
} from '@phosphor-icons/react'
import { useAuth } from '../lib/auth'
import { formatNumber } from '../lib/format'
import { Ico } from './Ico'
import { IDLE_TIMEOUT_MS } from '../lib/config'

const REPORTS_PATH = '/sikayetler'

/** `owner`: yalnızca sahip rolünde görünür (sunucu da 403 verir). Rol bilinene kadar sahip bağlantıları gizlidir. */
const NAV = [
  { to: '/', label: 'Sayaçlar', end: true, icon: ChartBarIcon, owner: false },
  { to: REPORTS_PATH, label: 'Şikayetler', end: false, icon: FlagIcon, owner: false },
  { to: '/kullanicilar', label: 'Kullanıcılar', end: false, icon: UsersIcon, owner: false },
  { to: '/icerik', label: 'İçerik', end: false, icon: ImagesIcon, owner: false },
  { to: '/yorumlar', label: 'Yorumlar', end: false, icon: ChatCircleTextIcon, owner: false },
  { to: '/duyurular', label: 'Duyurular', end: false, icon: MegaphoneSimpleIcon, owner: true },
  { to: '/ayarlar', label: 'Ayarlar', end: false, icon: GearSixIcon, owner: true },
  { to: '/yoneticiler', label: 'Yöneticiler', end: false, icon: IdentificationBadgeIcon, owner: true },
  { to: '/denetim', label: 'Denetim izi', end: false, icon: ClockCounterClockwiseIcon, owner: true },
] as const

const MENU_ID = 'ana-menu'

export function Layout() {
  const { logout, role, me, passwordChangeRequired, refreshCounts } = useAuth()
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const first = useRef(true)
  const toggleRef = useRef<HTMLButtonElement>(null)
  // Yalnızca dar ekranda anlamlı: geniş ekranda menü CSS ile hep açıktır.
  const [menuOpen, setMenuOpen] = useState(false)

  // Sayfa değişince odak ana alana taşınır (ekran okuyucu yeni içeriği duyurur); ilk yüklemede "İçeriğe geç" bağlantısı bozulmaz.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
    setMenuOpen(false)
    refreshCounts()
  }, [pathname, refreshCounts])

  // Geçici parolayla girildi: parola değişene kadar yalnızca "Hesabım" açılır (sunucu diğer uçlarda 403 PASSWORD_CHANGE_REQUIRED verir).
  if (passwordChangeRequired && pathname !== '/hesabim') return <Navigate to="/hesabim" replace />
  const nav = NAV.filter((item) => !item.owner || role === 'owner')
  const openReports = me?.openReports ?? 0
  const count = openReports > 99 ? '99+' : formatNumber(openReports)

  const onMenuKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !menuOpen) return
    setMenuOpen(false)
    toggleRef.current?.focus()
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        İçeriğe geç
      </a>
      <header className="topbar" onKeyDown={onMenuKeyDown}>
        <div className="topbar-head">
          <span className="brand">
            <img className="brand-logo" src="/logo.png" alt="" width="28" height="28" />
            <span>
              Foodbudy <span className="brand-sub">Yönetim</span>
            </span>
          </span>
          <button ref={toggleRef} type="button" className="btn btn-small menu-toggle" aria-expanded={menuOpen} aria-controls={MENU_ID} onClick={() => setMenuOpen((v) => !v)}>
            <Ico as={menuOpen ? XIcon : ListIcon} />
            Menü
            {openReports > 0 && !menuOpen ? (
              <>
                <span className="nav-count" aria-hidden="true">
                  {count}
                </span>
                <span className="sr-only">, {formatNumber(openReports)} açık şikayet</span>
              </>
            ) : null}
          </button>
        </div>
        <div id={MENU_ID} className={menuOpen ? 'menu menu-open' : 'menu'}>
          <nav aria-label="Ana menü" className="nav">
            <ul>
              {nav.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className="nav-item" onClick={() => setMenuOpen(false)}>
                    <Ico as={item.icon} />
                    {item.label}
                    {item.to === REPORTS_PATH && openReports > 0 ? (
                      <>
                        <span className="nav-count" aria-hidden="true">
                          {count}
                        </span>
                        <span className="sr-only">, {formatNumber(openReports)} açık</span>
                      </>
                    ) : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="menu-account">
            <NavLink to="/hesabim" className="nav-item" onClick={() => setMenuOpen(false)} title={me?.admin ? `${me.admin.displayName} · ${me.admin.email}` : 'Paylaşılan anahtar'}>
              <Ico as={UserCircleIcon} />
              {me?.admin ? me.admin.displayName : 'Hesabım'}
            </NavLink>
            <button type="button" className="nav-item" onClick={() => logout()}>
              <Ico as={SignOutIcon} />
              Çıkış yap
            </button>
          </div>
        </div>
      </header>
      <div className="content">
        <main id="main" ref={mainRef} tabIndex={-1} className="main">
          <Outlet />
        </main>
        <footer className="footer">
          Oturum yalnızca bu sekmede tutulur ve {Math.round(IDLE_TIMEOUT_MS / 60000)} dakika hareketsizlikte otomatik kapanır (kapatılan sekme geri yüklense bile).
        </footer>
      </div>
    </div>
  )
}
