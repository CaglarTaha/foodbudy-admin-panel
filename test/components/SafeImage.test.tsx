import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SafeImage } from '../../src/components/SafeImage'

const OLD = 'https://api.test/v1/media/profile-photos/x.jpg?sig=eski'
const NEW = 'https://api.test/v1/media/profile-photos/x.jpg?sig=yeni'

describe('SafeImage', () => {
  it('yüklenemezse süre dolumu, CSP img-src ve CORP ihtimallerini belirten metin gösterir', () => {
    const { container } = render(<SafeImage src={OLD} alt="Profil fotoğrafı 1" />)
    fireEvent.error(container.querySelector('img')!)
    const failed = screen.getByRole('img', { name: 'Profil fotoğrafı 1' })
    expect(failed.textContent).toContain('süresi dolmuş olabilir')
    expect(failed.textContent).toContain('img-src')
    expect(failed.textContent).toContain('Cross-Origin-Resource-Policy')
    expect(container.querySelector('img')).toBeNull()
  })

  it('adres değişince (yenilenen imzalı URL) hata durumu sıfırlanır ve görsel yeniden yüklenir', () => {
    const { container, rerender } = render(<SafeImage src={OLD} alt="Profil fotoğrafı 1" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()

    rerender(<SafeImage src={NEW} alt="Profil fotoğrafı 1" />)
    const img = container.querySelector('img')
    expect(img).not.toBeNull()
    expect(img!.getAttribute('src')).toBe(NEW)
    expect(container.textContent).not.toContain('Görsel yüklenemedi')
  })

  it('aynı adres yeniden çizilirse hata metni kalır (gereksiz yeniden deneme yok)', () => {
    const { container, rerender } = render(<SafeImage src={OLD} alt="a" />)
    fireEvent.error(container.querySelector('img')!)
    rerender(<SafeImage src={OLD} alt="a" />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('Görsel yüklenemedi')
  })

  it('tam boyut bağlantısı noopener noreferrer taşır', () => {
    render(<SafeImage src={OLD} alt="a" linkLabel="Tam boyutu aç" />)
    const link = screen.getByRole('link', { name: 'Tam boyutu aç' })
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.getAttribute('target')).toBe('_blank')
  })
})
