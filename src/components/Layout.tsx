import { useEffect, useRef } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ChartBarIcon,
  ChatCircleTextIcon,
  ClockCounterClockwiseIcon,
  FlagIcon,
  GearSixIcon,
  IdentificationBadgeIcon,
  ImagesIcon,
  MegaphoneSimpleIcon,
  SignOutIcon,
  UserCircleIcon,
  UsersIcon,
} from '@phosphor-icons/react'
import { useAuth } from '../lib/auth'
import { Ico } from './Ico'
import { IDLE_TIMEOUT_MS } from '../lib/config'

/** `owner`: yalnızca sahip rolünde görünür (sunucu da 403 verir). Rol bilinene kadar sahip bağlantıları gizlidir. */
const NAV = [
  { to: '/', label: 'Sayaçlar', end: true, icon: ChartBarIcon, owner: false },
  { to: '/sikayetler', label: 'Şikayetler', end: false, icon: FlagIcon, owner: false },
  { to: '/kullanicilar', label: 'Kullanıcılar', end: false, icon: UsersIcon, owner: false },
  { to: '/icerik', label: 'İçerik', end: false, icon: ImagesIcon, owner: false },
  { to: '/yorumlar', label: 'Yorumlar', end: false, icon: ChatCircleTextIcon, owner: false },
  { to: '/duyurular', label: 'Duyurular', end: false, icon: MegaphoneSimpleIcon, owner: true },
  { to: '/ayarlar', label: 'Ayarlar', end: false, icon: GearSixIcon, owner: true },
  { to: '/yoneticiler', label: 'Yöneticiler', end: false, icon: IdentificationBadgeIcon, owner: true },
  { to: '/denetim', label: 'Denetim izi', end: false, icon: ClockCounterClockwiseIcon, owner: true },
] as const

export function Layout() {
  const { logout, role, me, passwordChangeRequired } = useAuth()
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const first = useRef(true)

  // Sayfa değişince odak ana alana taşınır (ekran okuyucu yeni içeriği duyurur); ilk yüklemede "İçeriğe geç" bağlantısı bozulmaz.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  // Geçici parolayla girildi: parola değişene kadar yalnızca "Hesabım" açılır (sunucu diğer uçlarda 403 PASSWORD_CHANGE_REQUIRED verir).
  if (passwordChangeRequired && pathname !== '/hesabim') return <Navigate to="/hesabim" replace />
  const nav = NAV.filter((item) => !item.owner || role === 'owner')

  return (
    <>
      <a className="skip-link" href="#main">
        İçeriğe geç
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">
            <img className="brand-logo" src="/logo.png" alt="" width="28" height="28" />
            <span>
              Foodbudy <span className="brand-sub">Yönetim</span>
            </span>
          </span>
          <nav aria-label="Ana menü" className="nav">
            <ul>
              {nav.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    <Ico as={item.icon} />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <NavLink to="/hesabim" className="btn btn-small" title={me?.admin ? `${me.admin.displayName} · ${me.admin.email}` : 'Paylaşılan anahtar'}>
            <Ico as={UserCircleIcon} />
            {me?.admin ? me.admin.displayName : 'Hesabım'}
          </NavLink>
          <button type="button" className="btn btn-small" onClick={() => logout()}>
            <Ico as={SignOutIcon} />
            Çıkış yap
          </button>
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="main">
        <Outlet />
      </main>
      <footer className="footer">
        Oturum yalnızca bu sekmede tutulur ve {Math.round(IDLE_TIMEOUT_MS / 60000)} dakika hareketsizlikte otomatik kapanır (kapatılan sekme geri yüklense bile).
      </footer>
    </>
  )
}
