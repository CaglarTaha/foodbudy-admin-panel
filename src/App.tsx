import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useAuth } from './lib/auth'
import { AccountPage } from './pages/AccountPage'
import { AdminsPage } from './pages/AdminsPage'
import { AnnouncementsPage } from './pages/AnnouncementsPage'
import { AuditPage } from './pages/AuditPage'
import { CommentsPage } from './pages/CommentsPage'
import { SettingsPage } from './pages/SettingsPage'
import { ContentPage } from './pages/ContentPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ReportsPage } from './pages/ReportsPage'
import { StatsPage } from './pages/StatsPage'
import { UserDetailPage } from './pages/UserDetailPage'
import { UsersPage } from './pages/UsersPage'

function RequireAuth({ children }: { children: ReactNode }) {
  const { authenticated } = useAuth()
  const location = useLocation()
  if (!authenticated) return <Navigate to="/giris" replace state={{ from: location.pathname }} />
  return <>{children}</>
}

/** Sahip sayfaları: rol bilinmiyorsa bekler, moderatöre "yetki yok" der (sunucu zaten 403 verir; bu yalnızca arayüz). */
function RequireOwner({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  if (role === null) return <p className="loading">Yükleniyor…</p>
  if (role !== 'owner') return <p className="notice notice-warn">Bu sayfa yalnızca sahip rolündeki yöneticilere açık.</p>
  return <>{children}</>
}

export function App() {
  return (
    <Routes>
      <Route path="/giris" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<StatsPage />} />
        <Route path="sikayetler" element={<ReportsPage />} />
        <Route path="kullanicilar" element={<UsersPage />} />
        <Route path="kullanicilar/:id" element={<UserDetailPage />} />
        <Route path="icerik" element={<ContentPage />} />
        <Route path="yorumlar" element={<CommentsPage />} />
        <Route path="hesabim" element={<AccountPage />} />
        <Route path="duyurular" element={<RequireOwner><AnnouncementsPage /></RequireOwner>} />
        <Route path="ayarlar" element={<RequireOwner><SettingsPage /></RequireOwner>} />
        <Route path="yoneticiler" element={<RequireOwner><AdminsPage /></RequireOwner>} />
        <Route path="denetim" element={<RequireOwner><AuditPage /></RequireOwner>} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
