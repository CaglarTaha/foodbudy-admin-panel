import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Beklenmeyen çizim hatasında beyaz ekran yerine kurtarma sayfası. Hata içeriği ekrana/günlüğe YAZILMAZ. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Bilerek günlüğe yazılmaz: bileşen yığını/durum anahtar içeren bir değer taşıyabilir.
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="main" role="alert">
        <h1>Bir şeyler ters gitti</h1>
        <p>Sayfa beklenmeyen bir hata nedeniyle gösterilemedi.</p>
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Sayfayı yenile
        </button>
      </main>
    )
  }
}
