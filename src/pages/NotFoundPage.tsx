import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function NotFoundPage() {
  useDocumentTitle('Sayfa bulunamadı')
  return (
    <main className="main">
      <h1>Sayfa bulunamadı</h1>
      <p>
        <Link to="/">Sayaçlara dön</Link>
      </p>
    </main>
  )
}
