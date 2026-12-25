# Foodbudy Yönetim (backpanel.foodbudy.com)

Foodbudy moderasyon ve yönetim paneli: statik Vite + React + TypeScript arayüzü. Sunucu tarafı yoktur (SSR yok); yalnızca
`foodbudy-backend` içindeki `/admin/v1/*` yönetici API'sini çağırır. Üçüncü taraf betik, yazı tipi veya CDN kullanılmaz.

Sayfalar: **Giriş** (yönetici anahtarı), **Sayaçlar** (Premium sayaçları ve "Premium satışı" anahtarı dahil), **Şikayetler** (liste,
süzgeç, karar), **Kullanıcılar** (arama, ayrıntı: profil özeti, Premium bölümü, rızalar, sevdiği yemekler, fotoğraf küçük resimleri ve
kaldırma, oturum iptali, askıya alma), **İçerik** (Keşfet
gönderilerini kaldırma, mesaj kimliğiyle kaldırma), **Denetim izi**. Şikayet kartında mesaj/Keşfet gönderisi için TAM kimlik
kopyalanabilir gösterilir; mesaj şikayetindeki "Bu mesajı kaldır" bağlantısı İçerik sayfasını kimlik dolu ve onay penceresi açık getirir.
**Keşfet yorumu şikayeti (2026-12-03):** kartta yorum metni ile TAM yorum, gönderi ve yazar kimlikleri görünür; "İçeriği kaldır" yorumu
silmez, kullanıcılardan gizler. Kaldırılmış (şikayetli) yorum metniyle "Kaldırıldı" olarak incelemeye açık kalır; gönderisi silinmişse
gönderi kimliği yerine "Gönderi silinmiş" notu çıkar.

## Yerel çalıştırma

Gereksinim: Node 22 ya da üstü (`.node-version`: `22`; Cloudflare Workers Builds derlemesi de bu dosyayı okur).

```bash
npm install
npm run dev        # http://localhost:5188 (port sabit: strictPort)
```

Geliştirme sunucusu `/admin` isteklerini `http://localhost:4100`e (yerel API) vekiller; tarayıcı aynı kökene bağlandığından
CORS gerekmez. Bu repo yerel API'yi BAŞLATMAZ; önce yerel API'yi (port 4100) ayrıca çalıştır.

Yerel API için yönetici anahtarı üretmek (anahtar sunucuya yalnızca SHA-256 özetiyle verilir, en az 32 karakter olmalı):

```bash
KEY=$(openssl rand -hex 32)                 # panelde gireceğin anahtar (bir yere kaydetme)
printf '%s' "$KEY" | shasum -a 256          # çıktıdaki 64 haneli özet
# API ortamı:  ADMIN_API_KEYS="benim-adim:<özet>"      (ad: [a-z0-9_-], örn. taha)
```

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu (5188) |
| `npm run build` | `tsc --noEmit` + üretim derlemesi (`dist/`; `dist/_headers` içindeki API kökeni doldurulur) |
| `npm run preview` | Derlemeyi yerelde sun (5188; vekil YOK: derlemeyi `VITE_API_BASE=http://localhost:4100 npm run build` ile yap ve yerel API'de `ADMIN_PANEL_ORIGIN=http://localhost:5188` ayarla) |
| `npm test` | Vitest (API istemcisi, oturum/boşta çıkış, onay penceresi, sayfalar, güvenlik denetimleri) |
| `npm run typecheck` | Yalnızca tip denetimi |

## Ortam

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `VITE_API_BASE` | üretimde `https://api.foodbudy.com`, geliştirmede boş (vekil) | API'nin KÖKENİ (yol yok). Derleme zamanında CSP `connect-src`/`img-src` içine de yazılır. |

Yönetici anahtarı ASLA ortam dosyasına yazılmaz (`.env*` git'e girmez); giriş ekranında elle girilir.

## Güvenlik modeli

- **Anahtar saklama:** yalnızca `sessionStorage` (yalnızca bu sekmeye aittir, başka sekmeyle paylaşılmaz). Sekme kapanınca silinmesi
  GARANTİ DEĞİLDİR: tarayıcılar kapatılan sekmeyi/pencereyi "geri yükleyebilir" (Ctrl/Cmd+Shift+T, oturum geri yükleme) ve
  `sessionStorage` da geri gelir; bu yüzden güvenlik 15 dakikalık hareketsizlik sınırına dayanır (aşağıya bak). `localStorage`,
  çerez, URL ve günlük kullanılmaz. Her istekte `X-Admin-Key` başlığıyla gider (mevcut sunucu eklentisi `Authorization: Bearer` kabul etmez);
  `credentials: omit`, `cache: no-store`, `redirect: error`, `referrerPolicy: no-referrer`.
- **Giriş doğrulaması:** anahtar, kaydedilmeden önce `GET /admin/v1/stats` ile sınanır. Sunucu aynı `401` ile hem yanlış anahtarı hem
  izinsiz IP'yi (`ADMIN_ALLOWED_CIDRS`) reddeder; arayüz ikisini ayırt etmez ve bunu söyler.
- **Otomatik çıkış:** 15 dakika hareketsizlikte (etkinlik: işaretçi, klavye, kaydırma, dokunma) ya da sunucu `401` döndüğünde
  anahtar silinip giriş ekranına dönülür. Uyku/arka plan sonrası dolmuş süre etkinlikle yenilenmez.
  **Sayaç kalıcıdır:** son etkinlik zamanı da `sessionStorage`a (`foodbudy.admin.lastActive`, sır değil) EN ÇOK 10 saniyede bir yazılır
  (sayfa gizlenirken/kapanırken kalan değer son kez yazılır). Sayfa yenilense ya da kapatılan sekme geri yüklense de sayaç kaldığı
  yerden sürer; açılışta son etkinlik 15 dakikadan eskiyse anahtar silinir ve giriş ekranı "hareketsizlik" bildirimiyle açılır.
  Sınır: en çok ~10 saniyelik yazım gecikmesi (bu da yalnızca oturumu biraz erken kapatır) ve depolama kapalıysa sayaç yalnızca
  sayfa ömrü boyunca bellekte çalışır.
- **Hata iletileri:** kullanıcıya Türkçe, kod/duruma göre çevrilmiş metin gösterilir; sunucunun ham iletisi ve anahtar gösterilmez
  (sunucu iletisinde anahtar yankılanırsa silinir).
- **Tehlikeli eylemler:** içerik/fotoğraf/mesaj kaldırma, askıya alma, oturum iptali onay penceresi ister (ne olacağı + geri alınıp
  alınamayacağı). Odak "Vazgeç"te açılır.
- **XSS:** `dangerouslySetInnerHTML`, `innerHTML`, `eval`, satır içi `style` yok; kullanıcı içeriği (mesaj, başlık, ad) yalnızca metin
  olarak çizilir. `test/security/source.test.ts` bunları denetler.
- **CSP ve başlıklar** (`public/_headers` + `index.html` meta; tek kaynak `config/csp.ts`): `default-src 'self'`, `script-src 'self'`,
  `style-src 'self'`, `connect-src` yalnızca API kökeni, `img-src 'self'` + API kökeni, `frame-ancestors 'none'`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HTML için `Cache-Control: no-store`, `noindex`,
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` (GI-2; `preload` yok: preload kök alan adında yönetilir).
  **Görseller** (moderatör kapsamlı imzalı adresler) API'nin `PUBLIC_BASE_URL` kökeninden gelir. **API kökeni (`VITE_API_BASE`) ile
  `PUBLIC_BASE_URL` AYNI olmalıdır**; aksi halde (ör. medya ayrı bir CDN/depo kökenine taşınırsa) `img-src` o kökene de açılmalıdır
  (`config/csp.ts`), yoksa görseller sessizce "yüklenemedi" olur. Ayrıca görsel API'nin kökeninden, panelin kökeninden FARKLI bir
  siteden istendiği için API'nin `/v1/media/*` yanıtları `Cross-Origin-Resource-Policy: cross-origin` taşımalıdır (varsayılan
  `same-origin`/`same-site` bu paneldeki `<img>`i engeller). Bu panelin kendi `Cross-Origin-Resource-Policy: same-origin` başlığı
  yalnızca panelin KENDİ yanıtlarını korur; görsellere etkisi yoktur.
- **Veri en azaltma:** e-posta yalnızca maskeli (`a***@gmail.com`) görünür; doğum yılı/cinsiyet panelde yoktur; e-posta ile arama yoktur.
- **Sunucu tarafı korumalar** (bu arayüz bunların yerine geçmez): `ADMIN_API_KEYS` (adlandırılmış, özetli anahtar), `ADMIN_ALLOWED_CIDRS`,
  IP başına oran sınırı, her değiştirici işlemde `admin_audit_log`.

Sınırlar: tarayıcı uzantıları sayfa belleğini/`sessionStorage`ı okuyabilir; yönetici bilgisayarı güvenilir olmalıdır. Anahtar
paylaşılıyorsa denetim izinde ayrım yapılamaz: herkese ayrı adlandırılmış anahtar ver.

## API sözleşmesi eşlemesi

`foodbudy-backend/docs/dev/profile-viewonce-admin-contract.md` "D. Yönetici API" bölümü. İstemci: `src/api/client.ts` (tek HTTP
istemcisi, hata zarfı, zaman aşımı), `src/api/endpoints.ts` (uçlar), `src/api/types.ts` (tipler).

- Yeni uçlar imleçlidir (`?limit=&cursor=` → `{ data: { items, nextCursor } }`).
- Mevcut `GET /reports` düz dizi ve `offset` kullanır: istemci bunu `o:<ofset>` biçiminde yapay bir imlece çevirir; sunucu
  ileride `{ items, nextCursor }` dönerse imleç aynen kullanılır.

### Premium (2026-11-29; `foodbudy-backend/docs/api-contract.md` §8.6)

- **Kullanıcı ayrıntısı › Premium:** `GET /users/{id}` › `premium` (hesaplanmış hak: plan, kaynak, durum, bitiş, yenileme, mağaza, ürün,
  buddy seçimi son tarihi; mağaza abonelik satırları sandbox/canlı ortamıyla; deneme/geçiş/yönetici hak satırları, geri alınma ve veren
  anahtar ADI). **Premium ver:** `POST /users/{id}/premium` `{ hours }` (hazır 24 sa / 7 gün / 30 gün ya da özel 1-8784) veya `{ until }`
  (`datetime-local` bu bilgisayarın saat dilimiyle okunur, saat dilimli ISO gönderilir). **Admin Premium'unu geri al:** `DELETE
  /users/{id}/premium` YALNIZCA süresi dolmamış yönetici haklarını bitirir; mağaza aboneliği, satın alınmış geçiş ve deneme kalır (iade mağazadan).
- **Premium satışı:** sayaçlar ve satışın durumu Sayaçlar'da (`stats.premium`), anahtar yalnızca **Ayarlar › Üyelik ve güvenlik**te
  (`PUT /settings/paywall_enabled` `{ value }`; 2026-12-22'ye dek Sayaçlar'da ikinci bir anahtar vardı). Kapatmak uygulamadaki satın alma arayüzünü
  HERKES için gizler: onay penceresinde "anladım" kutusu işaretlenmeden onaylanamaz. Eksik mağaza anahtarı (Apple / Google Play) ayarın notlarında ve onay
  penceresinde yazar.
- Eski API sürümü `premium` alanını göndermezse Premium bölümü yalnızca bilgi verir, eylem ve anahtar gösterilmez.

### Premium yapay zekâ (2026-12-03; `foodbudy-backend/docs/api-contract.md` §8.6, §8.8)

- **Sayaçlar › Yapay zekâ (24 saat):** `stats.ai` › `mealEstimates24h` ve `bodyTypes24h` (son 24 saatte başarıyla sonuçlanan öğün tahmini ve
  vücut tipi analizi), `inputTokens24h` ve `outputTokens24h` (ret ve hatalar dahil tüm çağrıların token toplamı). Yalnızca içeriksiz toplamlar:
  panel kimsenin tahminini, vücut tipi sonucunu ya da fotoğrafını göstermez (sunucu da göndermez). Eski API `ai` göndermezse kart çizilmez.
- **Kullanıcı ayrıntısı › Rızalar:** yeni rıza türleri `meal_estimate` "Kalori tahmini" ve `body_type_analysis` "Vücut tipi analizi" olarak adlandırılır.

## Canlıya alma: backpanel.foodbudy.com

Bu repo hiçbir şeyi kendisi dağıtmaz. Adımlar Foodbudy'nin kendi hesaplarıyla, kullanıcı tarafından yapılır. `wrangler.jsonc` hazırdır:
özel alan adı (`routes`: `backpanel.foodbudy.com`, `custom_domain: true`) açık, workers.dev ve önizleme adresleri kapalı.

**Sıra:** önce API (adım 1: `api.foodbudy.com` özel alan adı ve Railway değişkenleri), sonra panel (adım 2-3), en son doğrulama
(adım 4). API hazır olmadan yayımlanan panel açılır ama her istekte "Sunucuya ulaşılamadı" der.

1. **API tarafı (Railway), ÖNCE bu:** `api.foodbudy.com` özel alan adı API servisine bağlı olmalı ve şu değişkenler ayarlanmalı:
   - `ADMIN_PANEL_ORIGIN=https://backpanel.foodbudy.com` (yalnızca köken; sonda `/` yok). Bu değer varken yalnızca `/admin/` yolları
     bu kökene CORS izni verir (`credentials` yok); tanımsızsa CORS kapalıdır ve panel "Sunucuya ulaşılamadı" der.
   - `ADMIN_ALLOWED_CIDRS=<yönetici ağı>` (virgüllü IPv4/IPv6 CIDR; ör. ofis/ev sabit IP'si `/32`). Boş bırakılırsa IP kapısı kapalıdır
     (yalnızca anahtar korur). Ayar sonrası `GET /admin/v1/diagnostics/client-ip` ile API'nin GERÇEK istemci IP'sini gördüğünü
     doğrula (vekil/`trustProxy` ayarı); yanlışsa kendi kendini kilitlersin.
   - `ADMIN_API_KEYS=ad:<sha256>` (kişi başına bir anahtar, yukarıdaki üretim yöntemiyle) ve `PUBLIC_BASE_URL=https://api.foodbudy.com`
     (**API kökeniyle aynı olmalı**: medya adresleri CSP `img-src` ile uyumlu olsun; farklıysa `config/csp.ts`te `img-src` genişletilmeli).
2. **Cloudflare hesabı ve DNS bölgesi:** Foodbudy'ye ait Cloudflare hesabında `foodbudy.com` bölgesi (zone) olmalı ve alan adı
   sağlayıcısında NS kayıtları Cloudflare'i göstermeli. `custom_domain: true` DNS kaydını ve TLS sertifikasını Cloudflare oluşturur:
   `backpanel.foodbudy.com` adına ait eski bir A/AAAA/CNAME kaydı varsa ilk dağıtımdan önce sil.
3. **Dağıtım:** aşağıdaki iki yoldan BİRİ (ikisi de aynı `wrangler.jsonc` ve aynı derlemeyi kullanır).
   - **A. Git bağlantılı (Workers Builds):** repo özel GitHub reposu `foodbudy-admin` olarak gönderildikten sonra Cloudflare panosu ›
     Workers & Pages › Create › Import a repository › `foodbudy-admin` (Cloudflare'in GitHub uygulamasına yalnızca bu repoya erişim ver).
     Ayarlar:

     | Alan | Değer |
     |---|---|
     | Proje (Worker) adı | `foodbudy-backpanel` (`wrangler.jsonc` içindeki `name` ile aynı olmalı) |
     | Üretim dalı (production branch) | `main` |
     | Kök dizin | repo kökü |
     | Build command | `npm ci && npm run build` |
     | Deploy command | `npx wrangler@4 deploy` (CLI yoluyla aynı ana sürüm) |
     | Build variables | `VITE_API_BASE=https://api.foodbudy.com` (sır değildir; derleme zamanı değişkenidir, Worker çalışma zamanı değişkeni DEĞİL) |

     Node sürümü `.node-version` dosyasından (`22`) gelir. Önizleme adresleri kapalı olduğundan üretim dışı dallar için derleme
     gerekmez ("Builds for non-production branches" kapatılabilir). Bundan sonra `main`e her gönderim derler ve dağıtır. Geri alma:
     panodaki Deployments sekmesinden önceki sürüm ya da `npx wrangler@4 rollback`.
   - **B. Komut satırı (CLI):** `npx wrangler@4 whoami` ile Foodbudy'ye ait hesapta olduğunu doğrula (bu makinedeki wrangler başka bir
     hesaba bağlı olabilir, oradan YÜKLEME yapma; gerekirse `npx wrangler@4 login`, tarayıcıda kullanıcı onaylar). Derleme:
     `npm ci && VITE_API_BASE=https://api.foodbudy.com npm run build` (çıktı `dist/`; `dist/_headers` içinde `%API_ORIGIN%`
     kalmadığını doğrula). Dağıtım: `npx wrangler@4 deploy`. Geri alma: `npx wrangler@4 rollback`.
4. **Doğrulama kontrol listesi** (canlıda, kullanıcıyla):
   - `curl -sI https://backpanel.foodbudy.com/` ve derin bir yol (`/kullanicilar/x`) için `Content-Security-Policy`,
     `Cache-Control: no-store`, `X-Content-Type-Options` başlıkları gelmeli. CSP içinde `connect-src https://api.foodbudy.com`
     görünmeli (`%API_ORIGIN%` değil).
   - Ön kontrol: `OPTIONS https://api.foodbudy.com/admin/v1/stats` (`Origin: https://backpanel.foodbudy.com`,
     `Access-Control-Request-Headers: x-admin-key`) → izin başlıkları dönmeli, gövde olmamalı. Başka bir `Origin` ile gelmemeli.
   - Panelde yanlış anahtar → "geçersiz" hatası; doğru anahtar → Sayaçlar. İzinli olmayan ağdan aynı `401`.
   - Bir şikayet/kullanıcı sayfasında görsellerin yüklendiğini gör (yüklenmezse: aşağıdaki "Görseller yüklenemedi"). Medya yanıtında
     `curl -sI "<görsel adresi>"` ile `Cross-Origin-Resource-Policy: cross-origin` başlığını doğrula.
   - 15 dakika hareketsiz bekleyince oturumun kapandığını gör. Sekmeyi kapatıp geri yükleyince (Ctrl/Cmd+Shift+T): son etkinlik 15
     dakikadan eskiyse giriş ekranı, tazeyse oturum açık gelir (sekme kapanınca anahtarın silinmesine GÜVENME; sınır hareketsizliktir).
   - Her kaldırma eyleminin Denetim izine düştüğünü gör.

## Sorun giderme

- **"Sunucuya ulaşılamadı":** API kapalı, `VITE_API_BASE` yanlış ya da `ADMIN_PANEL_ORIGIN` bu paneli içermiyor (tarayıcı CORS'u engeller).
- **Görseller "yüklenemedi":** (1) imzalı adres süresi dolmuş olabilir: sayfayı yenile. (2) Yenileme işe yaramıyorsa tarayıcı konsoluna
  bak: `Refused to load the image ... Content Security Policy` = medya kökeni `img-src` içinde değil (`API kökeni = PUBLIC_BASE_URL`
  olmalı ya da `config/csp.ts` genişletilmeli); `net::ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` = API'nin `/v1/media/*` yanıtında
  `Cross-Origin-Resource-Policy: cross-origin` yok.
- **Her istek 401:** anahtar/özet uyuşmuyor ya da IP `ADMIN_ALLOWED_CIDRS` dışında (sunucu ikisini ayırt etmez).
- **429:** yönetici uçları IP başına dakikada 30 istekle sınırlıdır; bir dakika bekle.
