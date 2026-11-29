import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { ChartBarIcon, ClockCounterClockwiseIcon, FlagIcon, ImagesIcon, SignOutIcon, UsersIcon } from '@phosphor-icons/react'
import { useAuth } from '../lib/auth'
import { Ico } from './Ico'
import { IDLE_TIMEOUT_MS } from '../lib/config'

const NAV = [
  { to: '/', label: 'Sayaçlar', end: true, icon: ChartBarIcon },
  { to: '/sikayetler', label: 'Şikayetler', end: false, icon: FlagIcon },
  { to: '/kullanicilar', label: 'Kullanıcılar', end: false, icon: UsersIcon },
  { to: '/icerik', label: 'İçerik', end: false, icon: ImagesIcon },
  { to: '/denetim', label: 'Denetim izi', end: false, icon: ClockCounterClockwiseIcon },
] as const

export function Layout() {
  const { logout } = useAuth()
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
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    <Ico as={item.icon} />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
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
