# Bireysel (B2C) — Kampanya kodları + Kanal raporu + Web ödemeleri

B2C görev 93'ün CRM tarafı (19.11 grill KA4 / KA8 / KA12). Menüde **Bireysel** grubu, yalnız ADMIN. Panel tarafı: YKS
deposu `docs/memory/YKS/modules/individual-b2c.md`, kural `lib/signup-code.ts`, migration `418_class_join_codes_and_referrals.sql`.

> ⚠️ **2026-11-19: kodlandı, commit'siz** (dal `b2c-kampanya-kodlari`, worktree `Desktop/_b2c_crm`). **Panel migration 418
> canlıya UYGULANMADI** → iki ekran da canlıda hata verir: `campaign_codes` / `student_signup_sources` yok (PGRST205 →
> 503 CONFIG_MISSING, ekranda "migration 418" notu), `student_referrals.institution_id / campaign_code_id` yok (42703 → 500).
> Yayın sırası: panel 418 → CRM push. B2C kuralı: kullanıcı "uygula / push" demeden ikisi de yapılmaz.

## Kampanya kodları (`/individual/campaign-codes`)

- CRM üretir, panelin `campaign_codes` tablosuna yazar (`lib/server/edoras.ts` → `insertEdorasCampaignCode`,
  `setEdorasCampaignCodeDisabled`). Alanlar: kod, kampanya adı, sahibi + türü (`creator` İçerik üreticisi / `publisher`
  Yayınevi / `ad` Reklam / `school` Okul / `other` Diğer), isteğe bağlı **son geçerli gün**, `created_by` = CRM e-postası.
- Kod YALNIZ getiren (atıf) yazar, hediye vermez; çok kişilik. **Silinmez** (getiren satırları `restrict` ile bağlı):
  "Kapat" = `disabled_at`, "Yeniden aç" = null. Koşullu güncelleme; durum zaten öyleyse yazılmaz, işlem kaydı da yok.
- Son gün dahil: `expires_at` = son günün ertesi 00:00 İstanbul (`campaignExpiresAt`); panel `expires_at <= now` reddeder.
- Liste en yeni üstte; "Kayıt" = `student_referrals` (source `campaign`) o koda bağlı satır sayısı, tüm zamanlar.
- **Kod kuralı panelle BİREBİR** (`lib/domain/individual/campaign-codes.ts` ↔ panel `lib/signup-code.ts` +
  `lib/join-code-format.ts`): kırp, boşluk/tire at, ı/i/İ → I, büyük harf, `^[A-Z0-9]{4,12}$`; 8 karakterin hepsi katıl
  kodu alfabesindeyse (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`) RET ("Bu biçim sınıf koduyla karışır…"). Panelde değişirse burası
  da değişir; testler aynı örnekleri kullanır (`campaign-codes.test.ts` ↔ panel `scripts/signup-code.test.ts`).
- Aynı kod (kapalı dahil) → unique `campaign_codes_code_key` → 409 `CAMPAIGN_CODE_TAKEN` (`lib/api/db-errors.ts`).
- İşlem kaydı: `CAMPAIGN_CODE_CREATED / DISABLED / ENABLED`, kayıt türü `campaign_code`, etiket = kod; sahibin adı yazılmaz.

## Kanal raporu (`/individual/channel-report`)

- Dönem seçici (varsayılan son 30 gün, en çok 400 gün; İstanbul günü, uçlar dahil). Salt okuma.
- **Getiren dağılımı:** `student_referrals.created_at` aralıkta → kaynak (Kurum kodu / Kampanya kodu / Öğretmen daveti)
  × getiren (kurum adı / kampanya adı + kod + sahibi / öğretmen adı = özel ders kurumunun adı) × kayıt sayısı, çoktan aza.
- **"Nereden duydun?":** `student_signup_sources.created_at` aralıkta; sekiz seçenek (0 dahil), yalnız istatistik (KA8).
- Kodsuz ve soruyu atlayan kayıtların satırı yok → raporda görünmez (ekranda yazılı). Öğrenci adı / telefonu okunmaz;
  gelir payı hesaplanmaz (KA4). Önce yeni tablo okunur: 418 yoksa anlaşılır 503 gelir.
- Saf toplama `lib/domain/individual/channel-report.ts` (testli); uç `GET /api/individual/channel-report?from&to`.

## Web ödemeleri (`/individual/web-payments`)

AI Koç'un uygulama dışı ödeme sayfasından (PayTR) gelen ödemeler — B2C ödeme grill'i OD4 (muhasebe listesi) + V5 (iade).
Panel tarafı: YKS `supabase/migrations/420_individual_web_payments.sql`, kurallar `lib/individual-billing.ts`.

> ⚠️ **2026-11-19: kodlandı, commit'siz** (dal `b2c-kampanya-kodlari`). **Panel migration 420 canlıya UYGULANMADI** → tablo /
> fonksiyon yok: PGRST205 / PGRST202 / 42P01 / 42883 → 503 CONFIG_MISSING → ekranda "Web ödemeleri henüz kurulmadı" kutusu
> (çökmez). Yayın sırası: panel 416 → 417 → 418 → 420 → CRM push.

- **Liste:** seçili ayın (ödenme anının İstanbul ayı, `?month=YYYY-MM`, varsayılan bu ay; Maliyet'in ay seçicisi
  `MonthPicker` — `@/features/costs`) `status in ('paid','refunded')` satırları, en yeni ödeme üstte. Durum süzgeci
  (`?state=all|granted|needs_refund|refunded`) istemcide, sayılar sekmede. Sütunlar: ödeme tarihi, sipariş no, ödeyen (ad,
  e-posta, telefon, il / ilçe), öğrenci (`students.full_name`, `user_id` boşsa "Hesap silinmiş"), ürün, KDV dahil tutar,
  çekilen tutar (fiyattan farklıysa sarı), dönem, durum.
- **Durum:** `refunded` → İade edildi; `settle_outcome` `started / extended / replaced_gift` → Hak verildi; `store_conflict /
  account_gone / amount_mismatch` (ve boş / bilinmeyen sonuç) → **İade gerekir** (kırmızı rozet + neden; ayda varsa üstte uyarı).
- **Sorgu sayısı satırdan bağımsız:** ödemeler (420 `paid_idx` kısmi indeksi) + öğrenci adları (200'erli `in`) + aynı döneme
  bağlı ödemeler (200'erli, `user_id` indeksiyle — `subscription_id`'de indeks yok; zincir aynı kişinin ödemeleridir).
- **Muhasebe dosyası (Excel):** `GET /api/individual/web-payments/export?month&state` → Excel TR CSV (`;` + BOM, `toCsv`),
  ekrandaki süzgeçle; bir ödeme bir satır: tarih, sipariş no, ödeyen ad / e-posta / telefon (boşluklu, baştaki 0 kalsın) /
  il / ilçe, ürün, KDV dahil, KDV oranı, net, KDV, çekilen, durum, iade tarihi. KDV ayrımı KDV dahil fiyattan, satış anındaki
  oranla: **`splitVatIncluded` panelle BİREBİR** (`lib/domain/individual/web-payments.ts` ↔ panel `lib/individual-billing.ts`;
  testler aynı örnekler: 35 000 → 29 167 + 5 833, 90 000 → 75 000 + 15 000).
- **"İade edildi olarak işaretle"** (yalnız `paid` satır): onay penceresi — iade PayTR panelinden ELLE yapılır; işaret
  öğrencinin AI Koç dönemini HEMEN kapatır; aynı döneme bağlı (süre uzatan) DİĞER ödenmiş ödeme sayısı yazılır (onların da
  süresi biter); hak verilmemiş satırda "erişim değişmez"; "Parayı PayTR panelinden iade ettim" kutusu işaretlenmeden düğme
  açılmaz. `POST /api/individual/web-payments/{orderId}/refund` → `individual_refund_web_payment(order, CRM e-postası)` →
  `{ outcome: refunded | already_refunded | not_paid | unknown_order, accessClosed }`, ekranda Türkçe bildirim
  (`refundOutcomeMessage`). İşlem kaydı yalnız `refunded`'da: `WEB_PAYMENT_REFUND_MARKED`, tür `web_payment`, etiket = sipariş
  no, ayrıntı yalnız `accessClosed` (ödeyenin / öğrencinin kişisel verisi yazılmaz). Geri alma yok.

## Dosyalar

`lib/domain/individual/{campaign-codes,channel-report,web-payments,schemas,types}.ts` · `lib/server/individual.ts` (+ Edoras erişimi
`lib/server/edoras.ts` sonunda) · `app/api/individual/**` · `features/individual/` · `app/individual/**` · metinler
`messages/features/individual.tr.json` (`individual.*`).

## Açık

- Kodun adı / sahibi / son günü sonradan düzenlenemez (karar yok; gerekirse kapat + yeni kod).
- B2C 77c "Öğretmenler" sayfası ayrı iş; aynı **Bireysel** menü grubuna girmesi düşünüldü.
