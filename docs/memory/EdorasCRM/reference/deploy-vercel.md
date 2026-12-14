# Vercel dağıtımı ve ortam değişkenleri

> ⚠️ **29.10.2026'dan beri canlı CRM Türkiye'de:** `https://tr-crm.edorasapp.ai` (app-1 Coolify, imaj `main` dalından derlenir, etiketi `:tr-hosting`; `tr-hosting` DALI 29.10'da silindi, push = yalnız `main`,
> veri db-1 `supabase-crm`). Vercel `edorascrm` artık YALNIZ yönlendirir: `vercel.json` `redirects` her yolu 307 ile
> tr-crm'e gönderir, Vercel cron'u kaldırıldı (rapor işi TR'de `edoras-crm-rapor.timer`). Vercel'e yeni özellik
> dağıtılmaz; aşağısı geçmiş kayıttır. Geri dönüş: `redirects` satırını sil + cron'u geri koy + CLI ile dağıt.

Durum (2026-10-01): **dağıtıldı** — Vercel ekibi `kamil-nissas-projects`, proje `edorascrm`, adres
`https://edorascrm.vercel.app` (**GitHub push'u üretimi GÜNCELLEMEZ** — dağıtım CLI ile elle, bkz. "Yayın yöntemi";
yerel klasör `vercel link` ile bağlı, `.vercel/` git dışı). Production env'leri eklendi: Supabase CRM (3), Edoras (2), `NEXT_PUBLIC_EDORAS_PANEL_URL`,
`NEXT_PUBLIC_APP_URL=https://edorascrm.vercel.app`, `CRON_SECRET` (aynı değer yerel `.env.local`'da), KCA Turso (2,
2026-10-14). **Eksik:** Resend
(`RESEND_API_KEY`, `EMAIL_FROM`), `ACCOUNTANT_EMAIL`, `PARASUT_*`. Preview ortamına env eklenmedi (CLI dal adı istiyor).
Özel alan adı bağlanınca `NEXT_PUBLIC_APP_URL`'i değiştirip yeniden dağıt. Framework: Next.js 16 (otomatik algılanır), build `next build`, Node 20+ (22 önerilir).
`vercel.json` yalnız cron içerir. Tüm değişkenler **Production** (+ istenirse Preview) ortamına eklenir. `NEXT_PUBLIC_*`
derlemeye gömülür → değiştirince yeniden dağıt.

## Yayın yöntemi (2026-10-09 ölçüldü)

Bu belge eskiden "GitHub `main`'e bağlı, her push üretime gider" diyordu — **yanlış**. `vercel ls`'teki deploy'ların
hepsi CLI kaynaklı, GitHub commit durumu boş; `5bf36ac` ve `2ff502b` push'landıktan sonra da üretim 08.10 deploy'unda
kaldı (yeni uçlar 404). Yayın:

1. CLI **yerel klasörü** yükler — commit'siz dosya varsa o da gider. Temiz kaynak kullan:
   `git worktree add --detach <yol> origin/main` → `.vercel/project.json`'ı ana klasörden kopyala.
2. `<yol>` içinde: `npx vercel deploy --prod --yes --scope kamil-nissas-projects` (scope verilmezse kişisel takımda arar).
3. Doğrula: yeni bir ucun kimliksiz isteği **404 → 401** olmalı; `vercel inspect <url> --scope kamil-nissas-projects`.
4. `git worktree remove <yol>`.

**Commit yazarı Vercel ekibinde olmalı.** CLI, klasördeki git bilgisini (HEAD commit'i, yazarı) de gönderir; HEAD'in
yazarı ekip üyesi değilse dağıtım **Blocked** kalır ("the commit author doesn't have permission…", `vercel inspect`'te
`reason`) ve CLI bitmeden bekler. Bulut oturumunun (claude.ai/code) commit'leri `Claude <noreply@anthropic.com>`
yazarlıdır → 2026-10-14 KCA commit'i (`8bb6295`) böyle takıldı. Çözüm: üstüne ekip üyesinin yazdığı bir commit (ör.
hafıza güncellemesi) ve onu yayınla. `Co-Authored-By: Claude` satırı sorun değil, yalnız yazar alanına bakılır.

Örnek: 2026-10-09 `2ff502b` → `dpl_51LNioBq8wy4QE5pnhfnvDBxg6sd` (`/api/institutions/<id>/modules` ve
`/api/growth/institutions/<id>/staff-activity` 401).

## Zorunlu

| Değişken | Değer / nereden | Gizli |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://orishbqniebbgdanazrp.supabase.co` | hayır |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | CRM projesi → API Keys → anon / publishable (`.env.local`'da var) | hayır |
| `SUPABASE_SERVICE_ROLE_KEY` | CRM projesi → API Keys → service_role (`.env.local`'da var) | **evet** |
| `EDORAS_SUPABASE_URL` | `https://bmjkpxbrmwxuildwakly.supabase.co` | hayır |
| `EDORAS_SUPABASE_SERVICE_ROLE_KEY` | edoras-admin `.env.local` (`.env.local`'da var) | **evet** |
| `NEXT_PUBLIC_APP_URL` | panelin üretim adresi, ör. `https://crm.edorasapp.ai` (anket linkleri bunu kullanır) | hayır |
| `CRON_SECRET` | `openssl rand -hex 32` ile üret; Vercel Cron Bearer başlığını kendisi ekler | **evet** |
| `WEBSITE_LEAD_INGEST_SECRET` | Web sitesi `/api/talep` sunucusuyla ortak rastgele sır; yalnız CRM sunucu env'si | **evet** |

## Önerilen / isteğe bağlı

| Değişken | Ne açar | Gizli |
| --- | --- | --- |
| `NEXT_PUBLIC_EDORAS_PANEL_URL` | demo giriş bilgisindeki panel adresi (boşsa `https://panel.edorasapp.ai`) | hayır |
| `RESEND_API_KEY` + `EMAIL_FROM` | anket e-postası, rapor e-postaları, fatura e-posta talebi. `EMAIL_FROM` Resend'de doğrulanmış alan adından, ör. `Edoras <crm@edorasapp.ai>` | anahtar **evet** |
| `ACCOUNTANT_EMAIL` | "Fatura kes → E-posta ile talep" (Resend de gerekir) | hayır |
| `PARASUT_CLIENT_ID`, `PARASUT_CLIENT_SECRET`, `PARASUT_USERNAME`, `PARASUT_PASSWORD`, `PARASUT_COMPANY_ID` | "Platforma aktar" (beşi birden) | secret + şifre **evet** |
| `PARASUT_PRODUCT_ID` | faturadaki hizmet (boşsa `EDORAS-LISANS` kodlu hizmet açılır) | hayır |
| `KCA_TURSO_DATABASE_URL` + `KCA_TURSO_AUTH_TOKEN` | Yönetim (Yönetim Görevleri, Network, Toplantı Notları): KCA Panel'in Turso veritabanı — değerler KCA Panel Vercel projesindeki `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`. **Production'a eklendi (2026-10-14; URL Config, token Secret).** Yoksa sayfa "ayarlanmamış" der | token **evet** |
| `KCA_EDORAS_PROJECT_ID` | Edoras ana projesinin KCA kimliği (boşsa adı "Edoras" olan tek ana proje) | hayır |
| `EDORAS_INDIVIDUAL_URL` + `EDORAS_CRM_INTERNAL_SECRET` | Bireysel → Kullanıcı ara'nın iki düğmesi ("Mağazadan yeniden çek", "Hesabı sil"): panelin BİREYSEL sunucusunun kökü (ör. `https://bireysel.edorasapp.ai`, sondaki `/` atılır) + panelin `CRM_INTERNAL_SECRET`'iyle AYNI sır (`openssl rand -hex 32`). Yalnız sunucu (NEXT_PUBLIC değil). Biri boşsa düğmeler "Bireysel sunucu henüz kurulmadı." der (uç 503 CONFIG_MISSING); arama + kart yine çalışır. **TR'de henüz tanımlı değil (2026-11-20).** | sır **evet** |

## Dağıtım sonrası

1. Supabase CRM projesi → Authentication → URL Configuration: Site URL ve Redirect URL'e üretim adresini ekle (şifre
   sıfırlama bağlantıları için). **Yapıldı (2026-10-01, `https://edorascrm.vercel.app`)** — alan adı değişirse güncelle.
2. `/login` → yönetici girişi; Kurumlar listesi Edoras'tan geliyorsa iki DB bağlantısı tamam.
3. Ayarlar → Raporlar → "Şimdi gönder" ile Resend'i dene.
4. Cron: Vercel → Settings → Cron Jobs'ta `/api/cron/reports` görünmeli. Hobby planında günde bir kez.
5. Fatura uçları `maxDuration = 60` (Hobby'de izinli). Anket oran sınırı bellek içi → sunucusuz örnek başına çalışır.
6. Supabase güvenlik danışmanı: Auth → "Leaked password protection" kapalı (WARN) — açılması önerilir.
