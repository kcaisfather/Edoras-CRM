# Bireysel (B2C) — Kampanya kodları + Kanal raporu + Web ödemeleri + Mağaza abonelikleri + Kullanıcı ara + Kurum öder AI Koç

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

## Günlük rapor (`/individual/daily-report`, 28.12)

Gün gün dört sayı: yeni kayıt, uygulamayı açan, deneme ekleyen, AI Koç başlatan. Kayıt olan güne basınca o gün kayıt olanlar (ad, sınıf, alan, il, saat, "Nereden duydun?"; telefon / e-posta yok). Yalnız ADMIN.

- Saf hesap `lib/domain/individual/daily-report.ts` (testli), birleştirme `lib/server/individual-daily.ts`, uçlar `GET /api/individual/daily-report?from&to` ve `/daily-report/{day}`.
- Kaynak Edoras `person_events` (gün = İstanbul günü) + `individual_subscriptions`; salt okuma, şema değişmedi.
- Kişi sayıları gün ve aralık içinde tekil: "Toplam" satırı günlerin toplamı DEĞİLDİR. İşlem yapan kişi `active_day` satırı olmasa da aktif sayılır.
- Sayılmayan: `edorasapp.ai` / `edorasdemo.com` e-postalı hesaplar ve mağazanın deneme ortamında alım yapmış hesaplar. "AI Koç başlatan" ücretsiz deneme haftasını içerir, hediyeyi içermez; bu yüzden gelir göstergesi değildir.
- Hesabını silen geçmiş günlerden de düşer.
- Sabah e-postası: zamanlanmış raporun `individualDaily` bölümü (bkz. [[reports]]); dün ve önceki gün, yalnız sayı, isim yok.
- İndirme sayıları: `GET /api/individual/store-downloads` → panelin bireysel sunucusu (`/api/public/crm-individual/store-downloads`, YKS `lib/store-downloads.ts`; mağaza anahtarları yalnız orada). Ayrı istek: mağaza kapalıyken rapor çalışır. "—" = mağaza o günü açıklamadı (App Store ertesi gün, Google Play 3–7 gün). Okul öğrencileri ve veliler dahil. Uzun aralıkta son 62 gün. E-postada her mağazanın son açıkladığı gün tarihiyle yazılır.

## Büyüme (`/individual/growth`, 30.12)

Öğrenci nereden geliyor, nereye kadar ilerliyor, hangi reklam daha ucuza getiriyor, neye karar verdik. Yalnız ADMIN, yalnız toplu sayı (ad / telefon / e-posta yok). **Yalnız önerir**: reklam hesabından yalnız okur, bütçeyi insan değiştirir.

> **30.12: sayfa yayında** (`20261230120000_crm_growth`). Otomatik okuma kodlandı, yayında değil: `20261230150000_crm_growth_auto` uygulanana dek ekran "henüz kurulmadı; sayılar elle girilir" der, her şey eskisi gibi çalışır. Kesin reklam bağı YKS 527'yi (`student_install_sources`) bekler; tablo yokken boş sayılır ve ekranda yazar.

- Saf hesap `lib/domain/individual/growth.ts` (huni, kaynak, öneri cümlesi), `growth-model.ts` (bütçe önerisi), `growth-paste.ts` (reklam dökümü), `growth-schemas.ts`; birleştirme `lib/server/individual-growth.ts`; uçlar `/api/individual/growth/**`. Ekran `features/individual/components/Growth*.tsx`.
- **Huni** (kayıt gününe göre): ilk 7 günde deneme (kayıt günü dahil) → 7.–13. günlerde geri geldi → AI Koç başlattı → ödedi. Süresi dolmayan kişi "yapmadı" değil "erken"dir; oran yalnız süresi dolanlardan, **payda 30'un altındaysa yüzde yazılmaz**.
- **"Ödedi" yaklaşıktır** (`isPaidSubscription`): aylıkta dönem sonu başlangıçtan 10 günden uzak, 3 aylık alındığı an, iade ödeme değil. Tabanı AI Koç başlatanlardır.
- **Kaynak sırası** (`sourceResolver`): bağlantıdaki reklam etiketi (`tag` ya da `link_tags`; kesin, yalnız Android; aynı etiket iki reklamdaysa o günlerde harcayan) → olası reklam (öğrenci o kanalı söyledi ve kayıt günü ya da önceki 3 günde o kanalda harcaması olan TEK öğrenci reklamı var) → yanıt → mağaza → site → bilinmiyor.
- **Reklam silinmez**, kapatılır; etiket tekildir (409 `GROWTH_TAG_TAKEN`). Günler (reklam, gün) başına tek satır, yeniden kaydetmek üzerine yazar. Yapıştırmada hatalı satır varken hiçbiri kaydedilmez.
- **Sınır günde 250 TL, bütün reklamlar** (`GROWTH_TOTAL_CAP_KURUS`): etkin kurum reklamlarının bütçesi düşülür, kalanı öğrenci reklamlarına bölünür. Model son 120 güne bakar; 30 kayıttan önce bütçe artırmaz / azaltmaz.
- **Sayılar elle girilmez** (saf plan `growth-sync.ts`, yazan `lib/server/individual-growth-sync.ts`): rapor zamanlayıcısının her turunda panelin bireysel sunucusundan (`/api/public/crm-individual/ad-stats`; Meta reklam, Google kampanya başına) son 28 gün okunur, 28.12.2026 öncesi okunmaz.
  - Eşleme: `external_id` → elle yazılmış `tag` bağlantıda geçiyorsa → aynı kanal + kitlede yayında tek elle eklenen kayıt → yeni kayıt (kitle: kampanya adında "kurum" varsa kurum). Bir kayda en çok bir reklam bağlanır; adaylarda yayındaki, sonra çok harcayan önde.
  - Yazar: yayın durumu, bütçe, `link_tags` (eskiler atılmaz), günler (gösterimsiz gün 0). **Yazmaz: ad, kitle, not, `tag`.**
  - Okunamayan ağın kayıtlarına dokunulmaz; okunan ağın listesinde olmayan bağlı reklam kapanır. Ağ durumu `crm_growth_sync`'te; ekran son okuma saatini ve aksayan ağı yazar. Günlük sayı düğmesi yalnız elle eklenen ya da ağı okunamayan reklamda çıkar.
- Öneriden yazılan karar o anki öneriyi ve sayıları `crm_growth_decisions` satırında saklar. Günlük öneri `crm_growth_snapshots`'a zamanlayıcıdan yazılır (bkz. [[reports]]).
- İşlem kaydı: `GROWTH_ARM_*`, `GROWTH_ARMS_SYNCED` (yalnız reklam kaydı değiştiyse, tur başına bir satır), `GROWTH_DAYS_SAVED`, `GROWTH_DECISION_*`, `GROWTH_SNAPSHOT_SAVED`.

## Kanal raporu (`/individual/channel-report`)

- Dönem seçici (varsayılan son 30 gün, en çok 400 gün; İstanbul günü, uçlar dahil). Salt okuma.
- **Getiren dağılımı:** `student_referrals.created_at` aralıkta → kaynak (Kurum kodu / Kampanya kodu / Öğretmen daveti)
  × getiren (kurum adı / kampanya adı + kod + sahibi / öğretmen adı = özel ders kurumunun adı) × kayıt sayısı, çoktan aza.
- **"Nereden duydun?":** `student_signup_sources.created_at` aralıkta; on seçenek (0 dahil; `search` ve `store` YKS 527 ile gelir), yalnız istatistik (KA8).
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
- **Mağazaya devir (MS6, panel 421, 2026-11-20):** web dönemi sürerken mağaza aboneliği gelirse panel ödemeye `takeover_at` +
  kullanılmayan gün oranında `refund_suggested_kurus` yazar → satır **İade gerekir** ("{tarih} tarihinde mağaza aboneliğine
  geçti · önerilen iade ₺X"), uyarı sayısına girer. İade penceresi bu satırda "dönem kapanır" demez (dönem zaten kapalı,
  öğrenci mağaza aboneliğiyle kullanıyor; işaret erişimi değiştirmez) ve önerilen tutarı yazar (kısmi iade olabilir).
  **421 uygulanmadan** iki sütun yok → ilk okuma 42703 → 420 sütunlarıyla yeniden okunur, devir alanları boş
  (`listEdorasWebPaymentsPaidBetween` + `withoutTakeover`; sayfa bozulmaz).
- **Sorgu sayısı satırdan bağımsız:** ödemeler (420 `paid_idx` kısmi indeksi) + öğrenci adları (200'erli `in`) + aynı döneme
  bağlı ödemeler (200'erli, `user_id` indeksiyle — `subscription_id`'de indeks yok; zincir aynı kişinin ödemeleridir).
- **Muhasebe dosyası (Excel):** `GET /api/individual/web-payments/export?month&state` → Excel TR CSV (`;` + BOM, `toCsv`),
  ekrandaki süzgeçle; bir ödeme bir satır: tarih, sipariş no, ödeyen ad / e-posta / telefon (boşluklu, baştaki 0 kalsın) /
  il / ilçe, ürün, KDV dahil, KDV oranı, net, KDV, çekilen, durum, iade tarihi, **önerilen iade** (yalnız mağazaya devirde), iade edilen. KDV ayrımı KDV dahil fiyattan, satış anındaki
  oranla: **`splitVatIncluded` panelle BİREBİR** (`lib/domain/individual/web-payments.ts` ↔ panel `lib/individual-billing.ts`;
  testler aynı örnekler: 35 000 → 29 167 + 5 833, 90 000 → 75 000 + 15 000).
- **"İade kaydet"** (yalnız `paid` satır; kısmi iade KI1, 07.12, panel migration **485**): iade PayTR panelinden ELLE yapılır,
  burada tutar yazılır. Tutar hazır gelir (kalan = çekilen − kayıtlı; mağazaya devirde önerilen iade). Kalanın tamamı →
  ödeme `refunded`, dönem HEMEN kapanır. Daha azı ve ödeme süren hak vermişse ekip **"Açık kalsın / Kapansın"** seçer
  (önceden seçili değil); açık kalırsa ödeme `paid` kalır, satırda "Kısmi iade: ₺X", sonraki iade birikir. Hak verilmeyen /
  devredilen ödemede seçim yok (kayıt `refunded` yapar). Dönem kapanacaksa aynı döneme bağlı diğer ödemeler yazılır;
  "Bu tutarı PayTR panelinden iade ettim" kutusu şart. `POST /api/individual/web-payments/{orderId}/refund`
  `{ amountKurus, closeAccess, previousKurus }` → `individual_refund_web_payment` (5 parametre) → `{ outcome: refunded |
  partially_refunded | already_refunded | not_paid | unknown_order | invalid_amount | changed, accessClosed }`.
  `previousKurus` tutmazsa `changed` (çift tık / iki sekme). İşlem kaydı `refunded` ve `partially_refunded`'da:
  `WEB_PAYMENT_REFUND_MARKED`, ayrıntı `accessClosed` + `refundedTl`. Geri alma yok. Kayıtlı tutar listede, Excel'de
  ("İade edilen (TL)", son sütun) ve kullanıcı arama kartında görünür. 485'ten önce işaretlenenlerde tutar boş.
  Muhasebe dosyasında KDV / net ayrımı satış tutarındandır; iade düşülmez, ayrı sütundadır.
  ⚠️ **485 uygulanmadan** iade kaydı çalışmaz (yeni parametreler yok → 503); liste 420 sütunlarıyla okunur ve devir
  alanları da boş kalır → 485, 421 ile birlikte uygulanmalı. İleride okul payı (%25) raporu yazılırsa `refunded_kurus`
  düşülmeli (bugün böyle bir rapor yok).

## Mağaza abonelikleri (`/individual/web-payments?tab=store`)

AI Koç'un uygulama içi (App Store / Google Play) abonelikleri — B2C mağaza grill'i MS8 + CRM sekmesi MC1–MC3 (2026-11-20).
**SALT OKUNUR:** düğme yok, CRM bu tabloya yazmaz; durumu panelin bireysel sunucusu (Apple / Google bildirimi + uygulamadaki
"Satın al / Geri yükle") yazar. Panel tarafı: YKS `supabase/migrations/421_individual_store_subscriptions.sql`, kurallar
`lib/individual-store-billing.ts`.

> ⚠️ **2026-11-20: kodlandı, commit'siz** (dal `b2c-kampanya-kodlari`). Tablo `individual_subscriptions` canlıda VAR (403/404),
> ama **421 sütunları yok** → PostgREST 42703 → burada 503 CONFIG_MISSING → ekranda "Mağaza abonelikleri henüz kurulmadı"
> (`storeSchemaError`). Genel `mapDbError` 42703'ü 500 yapar; bu dönüşüm yalnız bu okumada. Yayın sırası: panel 416 → 417 →
> 418 → 420 → 421 → CRM push.

- **Sekme:** sayfa `?tab=web|store` (varsayılan web). Radix Tabs `activationMode="manual"`: sekme URL'yi değiştirdiği için ok
  tuşu yalnız odaklar, Enter / Boşluk seçer. Etkin olmayan sekme bağlanmaz → istek de atılmaz.
- **Satır** = bir ios|android aboneliği (web / hediye satırı yok). Sütunlar: platform (App Store / Google Play + "Deneme"
  rozeti = `environment='sandbox'`), öğrenci (`user_id` ya da çift abonelikte `claimed_user_id` sahibinin adı; ikisi de boşsa
  "Hesaba bağlı değil"), ürün (`edoras_ai_koc_aylik/3ay` → "AI Koç · 1/3 ay", bilinmeyen ham), durum, yenileme (`auto_renew`:
  Açık / "İptal edildi · dönem sonunda biter" / Kapalı / —), dönem sonu, ilk kayıt, son eşitleme (`store_synced_at`).
- **Grup (MC1):** Etkin = `active|grace` + `user_id` dolu · **Bağlanamadı** = `active|grace` + `user_id` BOŞ (çift abonelik
  `claimed_user_id` ya da hesap silinmiş / hesaba bağlanamamış — veriden ayırt edilemez; para alınıyor, AI Koç açılmıyor →
  üstte kırmızı uyarı; Google yalnız onaylanmamış YENİ alımı 3 günde kendisi iade eder — askıdan dönen eski Google
  aboneliği iade EDİLMEZ, uyarı "öğrenciyle konuşun" der (panel H1/HK5 20.11); Apple'da öğrenci Apple'dan ister) · İade edildi · Bitti. Dört grup
  ayrık ve kapsayıcı (`storeGroup` ↔ `storeGroupWhere`, testte her durum × bağ birleşimi denetlenir). Ek süre (`grace`)
  satırında "Tahsilat düştü: 3 gün ek süre, erişim açık".
- **Süzgeç SUNUCUDA (MC2):** `GET /api/individual/store-subscriptions?group=live|unbound|refunded|expired|all&platform=all|ios|
  android&sandbox=0|1&page=0…` (bozuk değer 400; sayfa ≤ 999). URL'de `sgroup`, `platform`, `sandbox`, `spage` (Web
  sekmesinin `month` / `state`'iyle çakışmaz); süzgeç değişince ilk sayfa. Deneme satırları varsayılan GİZLİ. Sayfa 100, EN YENİ
  üstte (`created_at desc, id` — L8 20.11: `updated_at` sırası sayfa gezerken gelen bildirimle satırı kaydırıyordu).
- **Sorgu sayısı satırdan bağımsız:** önce bir sayfa, sonra dört grup sayımı (head) + öğrenci adları (200'erli) paralel —
  SIRA BİLEREK (M4 20.11): HEAD yanıtında hata gövdesi yok, 42703 kaybolurdu; sütun yoksa gövdeli sayfa sorgusu söyler. `updated_at`
  sıralaması için indeks yok (403'te yalnız `(user_id, updated_at desc)`); tablo hesap başına birkaç satır → tam tarama küçük.
- **Excel YOK (MC3):** tutar bu tabloda değil; mağaza gelirinin raporu ve faturası App Store Connect / Play Console'da.
- Saf kurallar `lib/domain/individual/store-subscriptions.ts` (testli; ürün kimlikleri panel `AI_COACH_WEB_PRODUCTS` kopyası),
  okuma `lib/server/edoras.ts` sonunda, bileşenler `StoreSubscriptionsTab` + `StoreSubscriptionsTable`.

## Kullanıcı ara (`/individual/users`)

Tek bir bireysel hesabı bulup salt okunur kartını açar; iki düğme — B2C görev G9, grill CG1–CG4 (2026-11-20). **Liste /
gezinme YOK.** Panel tarafı (paralel yazıldı): YKS `lib/individual-crm-support.ts` + `utils/supabase/individual-crm-support.ts`.

> ⚠️ **2026-11-20: kodlandı, commit'siz** (dal `b2c-kampanya-kodlari`). Arama + kart migration beklemez (eksik alanı gizler);
> iki düğme panelin bireysel sunucusu ve iki env tanımlanınca çalışır.

- **Arama (CG1):** tek kutu, cep telefonu YA DA e-posta, yalnız TAM eşleşme. Telefon yalnız TR cep: `0532 123 45 67`,
  `5321234567`, `+90 532…`, `90532…` → `05XXXXXXXXX` (panel `normalizeMobilePhone` kopyası); `profiles.phone in (05…, 5…)`
  + telefonla girişin yapay adresi `profiles.email = 5…@edoras.com`. E-posta kırpılır + küçük harf, `profiles.email` ile
  HARF DUYARSIZ tam eşleşme (L9 20.11: `ilike`, `% _ \` kaçırılır; PostgREST `*`'ı joker saydığı için `*` içeren adres `eq`
  — `emailLookupFilter`). Yapay adresle (`5…@edoras.com`) arama telefon aramasına döner. Harf içeren yazı (ad) ve bozuk
  girdi 400 "Cep telefonu (05xx…) ya da e-posta yaz." (istemci de aynı kuralla önce denetler). Arama değeri `POST
  /api/individual/users { q }` GÖVDESİNDE (L11 20.11 — eskiden `GET ?q=` adres satırı / erişim günlüğüne düşüyordu; GET
  artık yalnız `?userId=`), işlem kaydına yazılmaz.
- **Kapsam (CG2):** bulunabilen = bireysel kurumda (`institutions.is_individual`) öğrenci satırı VAR ya da
  `individual_subscriptions` satırı (user_id / claimed_user_id) ya da `individual_web_payments` satırı (user_id). Dışarıda
  kalan ya da olmayan → aynı nötr metin "Bu bilgiyle bireysel hesap ya da AI Koç alımı bulunamadı." (okul hesabı sızmaz).
  Birden çok hesap eşleşirse (seyrek) seçim listesi: ad + hesap türü + açılış (en çok 10); kart `?userId=` ile açılır,
  kapsam yeniden denetlenir. Olgular aday hesaplar için TOPLU okunur (sorgu sayısı hesap sayısından bağımsız).
- **Kart:** ad, telefon, e-posta (yapay `@edoras.com` / `@internal.local` adresi gösterilmez → "E-posta yok"), hesap açılışı
  + son giriş (Auth `getUserById`; `profiles.created_at` güvenilir değil, okunmaz — Auth okunamazsa kart yine açılır), hesap
  kimliği, hesap türü: "Bireysel" / "Kurum öğrencisi · <kurum adı>" (okul verisi gösterilmez) / "Öğrenci kaydı yok".
  **Bireysel kayıt** (yalnız bireysel öğrenci satırında): seviye (öğrencide tutulmaz → `term_student_classes` → etkin dönemin
  `classes.grade_level`; 13 = Mezun), il (416), getiren (`student_referrals`: kampanya kodu + adı / kurum kodu + kurum adı /
  öğretmen daveti + özel ders kurumu adı), "Nereden duydun?" (418). **AI Koç hakları:** her `individual_subscriptions`
  satırı (App Store / Google Play / Web / Hediye), ürün, durum (web / hediye dönemi geçince "Bitti"; mağaza satırı yalnız
  BAYATSA — dönem sonu + 7 gün geçmiş VE 3 gündür mağazadan okunmamış, panel M3 güvenlik ağı HK9/HK11 — "Bitti";
  panel `effectiveSubscriptionStatus` / `storeRowIsStale` kopyası), dönem sonu, yenileme + son eşitleme + "Deneme" rozeti (421), yalnız `claimed_user_id`
  eşleşirse "Bağlanamadı · çift abonelik"; etkin olan üstte. **Web ödemeleri:** son 20 (her durum; ödenmemişler
  "Tamamlanmadı" / "Başarısız", ödenmişler Web ödemeleri ekranıyla aynı durum).
- **Eksik migration (canlıda 416/418/420/421 YOK):** 42703 → temel sütunlarla yeniden okunur (il yok, getiren yalnız öğretmen
  daveti, abonelikte yenileme / deneme / son eşitleme sütunu yok, çift abonelik aranmaz, web ödemesinde devir yok);
  PGRST205 / 42P01 → "Nereden duydun?" alanı ve Web ödemeleri bölümü gizli. Hiçbiri 500 vermez.
- **"Mağazadan yeniden çek" (CG3):** yalnız ios/android satırında. CRM abonelik bu hesabın mı (user_id ya da claimed_user_id)
  ve mağaza satırı mı denetler (değilse 404), sonra `POST {EDORAS_INDIVIDUAL_URL}/api/public/crm-individual/store-resync
  { subscriptionId }`. Bildirim: "Mağazadan güncellendi: Etkin · dönem sonu …" / "Mağaza bu aboneliği tanımıyor." /
  ürün tanınmadı / "Bireysel sunucu henüz kurulmadı."; kart yeniden okunur. İşlem kaydı `INDIVIDUAL_STORE_RESYNCED`, tür
  `store_subscription`, kimlik = abonelik kimliği, ayrıntı `{ result, status }`.
- **"Hesabı sil" (CG4):** yalnız bireysel hesap. Engel (`deleteBlock`, düğme gösterilmez + sunucu 409
  INDIVIDUAL_NOT_DELETABLE): yönetici / öğretmen üyeliği ya da süper yönetici → personel; bireysel OLMAYAN kurumda öğrenci
  satırı ya da üyelik (veli dahil) → kurum kaydı; bireysel öğrenci satırı yok → bireysel değil. Bireysel kaydın KENDİ
  kurumundaki `institution_users` (rol `student`) satırı engel DEĞİL (kayıt akışı bu satırı yazar). Onay: telefonun son 4
  hanesi (telefon yoksa e-postanın tamamı; ikisi de yoksa hesap kimliğinin ilk 8 karakteri); düğme eşleşince açılır, sunucu
  DB + Auth'taki bilgiyle yeniden denetler (eşleşmezse 400). Sonra `POST …/delete-account { userId, acknowledgeSubscription }`.
  Panel 409 `active_subscription` → 409 INDIVIDUAL_ACTIVE_SUBSCRIPTION, panelin hazır Türkçe uyarısı pencerede, düğme "Yine de
  sil" (`acknowledgeSubscription: true`). Başarıda kart temizlenir, "Hesap silindi.". İşlem kaydı `INDIVIDUAL_ACCOUNT_DELETED`,
  tür `individual_account`, kimlik + etiket = kullanıcı kimliği, ayrıntı `{ acknowledgedSubscription }` (ad / telefon /
  e-posta YOK).
- **Panel çağrısı** (`lib/server/individual-panel.ts`, yorum saf `lib/domain/individual/panel-actions.ts`): POST + JSON,
  başlık `x-edoras-crm-secret`, `Cache-Control: no-store`, zaman aşımı yeniden çek 30 sn / sil 90 sn (L1 20.11; silme
  zaman aşımında metin "sonuç bilinmiyor, kartı yeniden arayın" + işlem kaydı `INDIVIDUAL_ACCOUNT_DELETE_UNCONFIRMED`),
  yönlendirme hata sayılır (sır başka adrese
  gitmesin). Env yoksa ya da panel 403 (sır uyuşmuyor) / 503 `not_configured` → 503 CONFIG_MISSING (sır sızmaz). Ağ hatası,
  zaman aşımı, metinsiz 5xx → 502 INDIVIDUAL_SERVER_UNREACHABLE "Bireysel sunucuya ulaşılamadı.". Panelin 400 / 404 / 409 /
  500 / 502 `error` metni `fields.message` ile ekrana geçer (INDIVIDUAL_PANEL_ERROR; en çok 500 karakter).
- Dosyalar: kurallar `lib/domain/individual/user-lookup.ts` + `panel-actions.ts` (testli), okuma `lib/server/edoras.ts`
  sonunda, akış `lib/server/individual-users.ts`, uçlar `app/api/individual/users/**` (`GET ?q | ?userId`, `POST
  [userId]/subscriptions/[subscriptionId]/resync`, `POST [userId]/delete`), ekran `IndividualUsersPage` + `IndividualUserCard`
  + `IndividualUserDeleteDialog`, metinler `individual.users.*`.

### AI Koç hediyesi — elle (Edoras 440, kullanıcı kararı 27.11)

- Türkiye geneli denemenin otomatik 7 günü KALDIRILDI; hediye yalnız buradan. Kartta "AI Koç hediyesi" bölümü
  (440 yoksa gizli): **Hediye ver** — hazır 7 / 30 / 90 gün ya da elle 1–365, not ZORUNLU (3–500); ücretli hak
  (App Store / Google Play / web) sürerken düğme kapalı, panel de `paid_active` döner. Süren hediyeye günler EKLENİR.
  Etkin hediye satırında **Geri al** (not zorunlu): satır hemen biter, silinmez; üst üste verilen günlerin tamamı gider.
- Yalnız ADMIN. Uçlar `POST /api/individual/users/{userId}/gift` `{ days, note }` → `{ outcome, periodEnd }`,
  `POST /api/individual/users/{userId}/subscriptions/{subscriptionId}/revoke-gift` `{ note }` → `{ outcome }`.
  CRM panel veritabanındaki `individual_crm_grant_gift` / `individual_crm_revoke_gift`'i DOĞRUDAN çağırır (iade gibi;
  kilit + defter panelde). "Kim verdi" = CRM kullanıcısının e-postası; geçmiş Edoras `individual_gift_events`'ten.
- İşlem kaydı `INDIVIDUAL_GIFT_GRANTED` (gün + sonuç) / `INDIVIDUAL_GIFT_REVOKED` (abonelik kimliği); NOT yazılmaz.
- Kod: saf `lib/domain/individual/gifts.ts` (+ test), şemalar `schemas.ts`, Edoras çağrıları `lib/server/edoras.ts`
  sonu, iş `lib/server/individual-users.ts`, pencereler `features/individual/components/IndividualGiftDialogs.tsx`.
- 440 canlıya ÇIKMAZ (B2C); 440 yokken bölüm gizli, yazma 503 "henüz kurulmadı".

## Kurum öder AI Koç (`/individual/school-ai-coach`)

B2C görev 92 "Kurum öder" (grill DO1–DO8, 01.12; **03.12 KOLTUKLU oldu — KO1–KO5, Edoras 465**). Panel tarafı: YKS
`supabase/migrations/448_school_paid_ai_coach.sql` + `465_school_ai_coach_seats.sql` (panel modülü `ai_coach_school`,
varsayılan KAPALI). ~~Açıkken okulun bütün öğrencileri AI Koç'u ücretsiz kullanır~~ → 465: hak = anahtar açık ∧ koltuk ∧
öğrenci etkin (aday değil, pasif değil). Koltuk SAYISINI CRM yazar, hangi öğrenciye verileceğini kurum yöneticisi panelde
seçer (Öğrenciler → "Koltukları yönet"). **Rapor SALT OKUNUR; fatura ELLE kesilir.**

> ⚠️ **2026-12-01: kodlandı, commit'siz** (dal `b2c-dershane-oder`). **448 hiçbir canlı veritabanına UYGULANMADI** →
> `school_ai_coach_months` yok → PGRST205 / 42P01 → 503 CONFIG_MISSING → ekranda "Henüz kurulmadı … 448" kutusu.

- **Ay:** `?month=YYYY-MM` (İstanbul ayı, varsayılan bu ay; Maliyet'in `MonthPicker`'ı, `resolveWebPaymentMonth`).
  Defterdeki `month` = ayın ilk günü (`schoolAiCoachMonthDate`).
- **Satır** = o ay defterde en az bir satırı olan kurum: kurum adı, **sayılan öğrenci** (o ay en az bir gün hakkı açık
  olan öğrenci ayın tamamı; öğrencisi silinmiş `student_id` null satır da ayrı sayılır), **faturalanacak öğrenci** (DO5:
  sayılan 0 ise 0, değilse en az **20** (KO1; 448'de 50'ydi) — "(en az)" notu), **tutar** = faturalanan × 200 TL (20 000 kuruş), **modül şu an**
  (`institution_panel_modules` satırı; satır yoksa / NULL ise katalog `default_enabled`). Ada göre sıralı, altta Toplam.
- Defteri yalnız panel yazar (anahtar açılınca tetikleyici + gece 00:10 işi); kapanan kurumun geçmiş ayı raporda kalır.
- **Excel:** istemcide `downloadCsv` (";" + BOM, Maliyet / Büyüme listeleriyle aynı); ekrandaki tablo + Toplam satırı.
- **Sorgu sayısı satırdan bağımsız:** defter (`institution_id, student_id`, `fetchAll` 1000'erli sayfa) → kurum adları +
  modül durumu (200'erli, paralel). `month` için indeks yok (unique index `(institution_id, month, student_id)`); tablo küçük.
- **Anahtar kapısı (DO7):** Kurum ayrıntısı → Panel modülleri kartında `ai_coach_school` AÇILIRKEN `setEdorasPanelModule`
  → `assertSchoolAiCoachAllowed` kurumun `program`, `is_individual`, `is_tutor`'unu okur; YKS değilse / bireysel / özel
  öğretmen kurumuysa 409 `AI_COACH_SCHOOL_NOT_YKS` ("AI Koç yalnız YKS kurumunda açılır…"). Kapatmak serbest. Modül
  aç/kapa zaten yalnız ADMIN (`PATCH /api/institutions/{id}/modules`, DO2). Kural saf `schoolAiCoachBlock` ↔ 448'in
  `school_ai_coach_institution` koşulu.
- Dosyalar: kurallar `lib/domain/individual/school-ai-coach.ts` (+ test), okuma `lib/server/edoras.ts` sonu
  (`listEdorasSchoolAiCoachMonthRows`, `getEdorasSchoolAiCoachModuleStates`), akış `lib/server/individual.ts`
  `getSchoolAiCoachReport`, uç `GET /api/individual/school-ai-coach?month`, ekran `SchoolAiCoachPage`, metinler
  `individual.schoolAiCoach.*`.
- **Koltuk sayısı (465, KO1/KO2; CRM 0a7f523 origin/b2c):** Kurum ayrıntısı → Panel modülleri → "Edoras AI Koç — Kurum
  Öder" satırının altında `SchoolAiCoachSeatsEditor`: "AI Koç koltukları: dolu/sınır" + "Koltuk sayısı" + Kaydet (yalnız
  ADMIN; diğer rollerde yalnız doluluk). Uç `GET/PUT /api/institutions/{id}/ai-coach-seats` (`schoolAiCoachSeatLimitSchema`,
  0–100 000) → `lib/server/edoras.ts` `getEdorasSchoolAiCoachSeats` (RPC `school_ai_coach_seat_summary`) /
  `setEdorasSchoolAiCoachSeatLimit` (`school_ai_coach_plans` upsert, `updated_by = crm:<ad>`); denetim kaydı
  `SCHOOL_AI_COACH_SEATS_CHANGED`. Doluluğun altına inmek serbest (verilmiş koltuklar kalır, yalnız yeni koltuk
  engellenir). 465 yoksa okunamaz → "Henüz kurulmadı" notu. Öğrenci seçimi CRM'de YOK (yalnız panel yöneticisi).
  `SCHOOL_AI_COACH_MIN_BILLED` ↔ panel `lib/school-ai-coach.ts` `SCHOOL_AI_COACH_MIN_BILLED_STUDENTS` (ikisi de 20) elle eş tutulur.
- **Tur (03.12, yerel yığın, GEÇTİ):** anahtar aç → koltuk 1 kaydet ("0/1 dolu", plan satırı `crm:<ad>`) → panelde
  yönetici sınırı aşamadı, 1 öğrenciye verdi, emülatörde "Okulun sana AI Koç verdi" çıktı, geri alınınca bitti.
  Yerel CRM düzeneği: 27 migration'ı yerel DB'ye uygula, GoTrue ile kullanıcı + `crm_staff` ADMIN, `.env.local`'de
  iki Supabase de 54321, `next dev --webpack`; bitince `crm_*` tablo + fonksiyonlarını DROP et, sonra kullanıcıyı sil.

## Dosyalar

`lib/domain/individual/{campaign-codes,channel-report,web-payments,store-subscriptions,user-lookup,panel-actions,school-ai-coach,schemas,types}.ts`
· `lib/server/individual.ts` + `lib/server/individual-users.ts` + `lib/server/individual-panel.ts` (+ Edoras erişimi
`lib/server/edoras.ts` sonunda) · `app/api/individual/**` · `features/individual/` · `app/individual/**` · metinler
`messages/features/individual.tr.json` (`individual.*`).

## Açık

- **Kısmi iade tutarı kaydedilmiyor:** mağazaya devirde önerilen iade kısmi olabilir, ama "İade edildi" işareti yalnız durumu
  yazar (420 `individual_refund_web_payment` tutar almaz) → Excel'de "İade edildi" satırının gerçekte ne kadar iade edildiği
  yok (yalnız "Önerilen iade"). Gerekirse 420/421'e `refunded_kurus` + fonksiyona parametre (şema kararı, kullanıcıda).

- Kodun adı / sahibi / son günü sonradan düzenlenemez (karar yok; gerekirse kapat + yeni kod).
- ~~Kullanıcı ara ↔ panel silme kapısı uyuşmazlığı~~ DÜZELDİ 2026-11-20: panel `handleCrmDeleteAccount` artık yalnız bireysel
  OLMAYAN kurumdaki üyeliği ya da her yerde admin/teacher rolünü engel sayar (`blockingMembershipCount`, panel
  `lib/individual-crm-support.ts` + test); bireysel kurumdaki rol `student` üyeliği engel değil — CRM `deleteBlock` ile aynı. Okuldan ayrılan öğrencinin PASİF
  (`is_active=false` ya da `deleted_at`) öğrenci üyeliği de engel değil; personel rolü pasif olsa da engeller (L10 20.11).
- `EDORAS_INDIVIDUAL_URL` + `EDORAS_CRM_INTERNAL_SECRET` TR CRM ortamında henüz tanımlı değil; panelde `CRM_INTERNAL_SECRET`.
- B2C 77c "Öğretmenler" sayfası ayrı iş; aynı **Bireysel** menü grubuna girmesi düşünüldü.
