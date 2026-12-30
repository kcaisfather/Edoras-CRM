# EdorasCRM — ajan notları

Edoras'ın şirket içi paneli (kurum / demo / lisans / ödeme). DeepSportAdmin'den (`Desktop/DeepSportAdmin`)
kopyalanıp Supabase'e taşındı (DeepSport'un taşınabilir modüllerinin hepsi taşındı, 2026-10-01). Ayrıntı: `README.md`.
Repo: `Desktop/Edoras-CRM` → GitHub `kcaisfather/Edoras-CRM` (`main`).

> ⚠️ **CANLI CRM 29.10'DAN BERİ TÜRKİYE'DE** (`tr-crm.edorasapp.ai`, veri db-1 `supabase-crm-db`). Aşağıda ve belgelerde geçen
> `orishbqniebbgdanazrp` / `bmjkpxbrmwxuildwakly` donmuş Supabase Cloud'dur: oraya uygulanan migration "başarılı" görünür ama TR'ye
> ulaşmaz (`supabase-crm` MCP bu yüzden `.mcp.json`'dan kaldırıldı; `.env.local` hâlâ Cloud'u gösterebilir). YKS deposundan:
> migration `infra/tr/tr-migration.sh --crm <dosya>` (kuru deneme; `--uygula` kullanıcıda), okuma `infra/tr/tr-sorgu.sh --crm "select …"`.
> Yayın: `git push --atomic origin <sha>:refs/heads/main <sha>:refs/heads/kamil`.

> **Modüler hafıza:** konu başına notlar `docs/memory/EdorasCRM/` altında — önce
> [docs/memory/EdorasCRM/index.md](docs/memory/EdorasCRM/index.md)'yi oku. Bir modülün davranışı, kuralı ya da ortam
> değişkeni değişince ilgili hafıza dosyasını aynı commit'te güncelle.
>
> - Mimari → [architecture.md](docs/memory/EdorasCRM/architecture.md) · Veri modeli + migration listesi →
>   [data-model.md](docs/memory/EdorasCRM/data-model.md) · Yetki → [auth.md](docs/memory/EdorasCRM/auth.md) ·
>   Kalıplar → [patterns.md](docs/memory/EdorasCRM/patterns.md)
> - Modüller → `docs/memory/EdorasCRM/modules/` (kurum-demo, crm-leads, tasks-rules, cold-lists-import, surveys,
>   sales-invoices + Paraşüt, growth-analytics, activity-costs, reports, settings-team, management-kca, question-pool)
> - Vercel env listesi → [reference/deploy-vercel.md](docs/memory/EdorasCRM/reference/deploy-vercel.md) · Entegrasyonlar,
>   kararlar, runbook → `docs/memory/EdorasCRM/reference/`

## En kritik kurallar

1. **İki veritabanı.** CRM verisi ve CRM girişleri EdorasCRM'in kendi projesinde (`orishbqniebbgdanazrp`,
   migration'lar `supabase/migrations/`). Edoras'ın canlı veritabanına (`bmjkpxbrmwxuildwakly`, edoras-admin
   `Desktop/YKS` + mobil `Desktop/EdorasApp`) yalnız sunucudan ve yalnız `lib/server/edoras.ts` ve `lib/server/edoras-usage.ts` (Müşteri analizleri: salt okunur `select` / `head` sayım + tek hafif okuma RPC'si `staff_activity_summary`; yazan ya da ağır RPC yok) üzerinden
   gidilir: kurum listesi, kullanım sayıları, demo açarken kurum + dönem + kurum yöneticisi, kurumun panel modülü
   satırı (`institution_panel_modules` upsert — Muhasebe vb. aç/kapa), **mesajlaşma yetkileri** (yalnız ADMIN, yalnız
   `messaging` modülü açıkken: 4 anahtar `institution_feature_settings` upsert + öğretmenin `permission_overrides` içinde
   yalnız `messaging.parents` — `lib/domain/institutions/messaging-permissions.ts`), **birebir sayım modu** (yalnız ADMIN:
   `institution_feature_settings` → `private_lesson_counting` upsert, `hours | records` —
   `lib/domain/institutions/private-lesson-counting.ts`), **kurum yöneticisi hesapları** (yalnız ADMIN:
   giriş e-postası = Auth + `profiles.email` birlikte, şifre sıfırlama, o kurumdaki üyeliğin `is_active`'i; telefon / TC
   ile giren hesabın adresi değişmez, süper yöneticiye dokunulmaz — `lib/domain/institutions/edoras-accounts.ts`),
   **Bireysel kampanya kodları** (yalnız ADMIN: `campaign_codes` ekle / kapat / yeniden aç; kanal raporu `student_referrals`
   + `student_signup_sources`'u yalnız sayı olarak okur — YKS migration 418, `docs/memory/EdorasCRM/modules/individual-b2c.md`),
   **AI Koç web ödemeleri** (yalnız ADMIN: `individual_web_payments` + `students.full_name` salt okuma, muhasebe CSV'si; tek
   yazma YKS 420 `individual_refund_web_payment` — "İade edildi" işareti, öğrencinin AI Koç dönemini hemen kapatır; aynı
   sayfada salt okunur "Mağaza abonelikleri" sekmesi: `individual_subscriptions` ios/android satırları, YKS 421),
   **Bireysel → Kullanıcı ara** (yalnız ADMIN, G9: tek hesabın kartı telefon / e-posta TAM eşleşmeyle, SALT okuma; iki
   düğme — "Mağazadan yeniden çek", "Hesabı sil" — Edoras DB'ye değil panelin BİREYSEL sunucusuna HTTP ile gider:
   `lib/server/individual-panel.ts`, env `EDORAS_INDIVIDUAL_URL` + `EDORAS_CRM_INTERNAL_SECRET`; CRM'de mağaza anahtarı yok).
   **Bireysel → Kurum öder AI Koç** (yalnız ADMIN, Edoras 448: `school_ai_coach_months` + `ai_coach_school` modül durumu
   SALT okuma; panel modülü kapısı `ai_coach_school`'u yalnız YKS okulunda açar).
   **Bireysel → Büyüme** (yalnız ADMIN: huni için `person_events`, `student_signup_sources`, `student_install_sources`,
   `individual_subscriptions` SALT okuma, yalnız toplu sayı; reklam, gün, karar ve öneri kayıtları CRM'in `crm_growth_*` tablolarında).
   **Edoras şeması değiştirilmez**; şema gerçeği edoras-admin'dedir (`docs/memory/YKS/data-model.md`).
   **Üçüncü kaynak KCA Panel (Turso, kca-panel.vercel.app — Yönetim menüsü):** yalnız `lib/server/kca.ts` + `kca-store.ts`;
   yalnız Edoras etiketli kayıtlar (kök "Edoras" ana projesi + alt projeleri), KCA Panel yetkisiyle (personel KCA hesabını
   şifresiyle bağlar); KCA şeması değiştirilmez → `docs/memory/EdorasCRM/modules/management-kca.md`.
2. **İki veritabanı arasında transaction yok.** Birden fazla adımlı yazım (demo açma) her adımın geri alma
   işini `createCompensator()`'a kaydeder; hata olursa `rollback()`.
3. **Kural veritabanında da durur.** Sunucu `service_role` kullanır, RLS'i görmez. Demo, ücretli ve ödeme
   kuralları CRM projesinde CHECK kısıtları ve tetikleyicilerle zorunlu. Kural değişirse üç yeri birlikte
   güncelleyin: `lib/domain/institutions/{rules,schemas}.ts`, migration, testler.
4. **SQL değişikliği önce testte.** `supabase/tests/*.test.ts` (PGlite, bellek içi Postgres) ile
   doğrulanır, sonra TR CRM veritabanına uygulanır (YKS `infra/tr/tr-migration.sh --crm`; yukarıdaki uyarı).
5. **Veri yalnız `/api` üzerinden.** Her uç `requireStaff()` ile başlar; ADMIN işi `requireStaff({ role: "ADMIN" })`.
   CRM_AGENT'a tutar/TC/VKN/adres sunucuda boşaltılır. `service_role` anahtarları yalnız `lib/supabase/server.ts`.
   Tek istisna müşteriye açık anket yolları (`/s/*`, `/api/public/*`, `lib/permissions.ts` → `CUSTOMER_PUBLIC_PATHS`):
   oturum yok; yalnız token ile çalışır, oran sınırlıdır (`lib/server/public-surveys.ts`) ve yalnız anket içeriği ile
   alıcının ilk adını döndürür. Bu listeye yeni yol eklemek güvenlik kararıdır.
6. **Hata metni istemciye gitmez.** Veritabanı hatası `lib/api/db-errors.ts` ile koda çevrilir. PostgREST
   `details` alanı satırın tamamını (TC dahil) taşıdığı için ne döndürülür ne loglanır.
7. **Yalnız Türkçe.** Metinler `messages/tr.json`'da. DeepSport'tan taşınan kodda `@/i18n/routing` →
   `@/lib/navigation` yapılır.
8. **Node 20:** supabase-js sunucuda WebSocket ister → sunucu istemcilerine `SERVER_REALTIME` (`ws`) verilir.
9. **Her yazma işlemi işlem kaydına yazılır** (`recordAudit` → `crm_audit_logs`, yalnız eklenir). `details`'e kişisel
   veri (TC, VKN, adres, telefon, e-posta, şifre) yazılmaz.
10. **Modül mesajları** `messages/features/<ad>.tr.json`'da; yeni dosya `i18n/request.ts` → `loadFeatureMessages`'e eklenir.
11. **`useSearchParams` kullanan sayfa** (`useUrlParam` dahil) route dosyasında `<Suspense>` ile sarılır; yoksa derleme kırılır.
12. **Migration testi** `supabase/tests/harness.ts` ile: tüm migration'lar sırayla uygulanır. Yeni migration → yeni test dosyası.

## Kararlar (kurucu, 2026-09-29)

- 1 dönem = 1 yıl (`TERM_YEARS`, aralık `[başlangıç, bitiş)`). Ücretli lisans 1 dönem; yenileme süren lisansın bitişinden başlar.
- **Demo süresi kurum bazlı (2026-10-12; eski "demo da 1 yıl, uzatma yok" kalktı):** her demo açılışında seçilir (14 gün /
  1 ay / 3 ay / 1 yıl ya da özel bitiş; hazır / varsayılan süre YOK, alan zorunlu), açık demonun bitişini sonradan yalnız
  yönetici (ADMIN) uzatır ya da kısaltır (işlem kaydı `DEMO_END_UPDATED`). DB: bitiş > başlangıç
  (`20261012120000_crm_demo_duration`). Süre dolunca kurum pasife DÜŞMEZ, yalnız "Demo bitti" görünür.
- Demo için zorunlu: yetkili ad soyad, kurum adı, telefon, e-posta.
- Ücretli hesap ve ödeme için zorunlu: adres + (TC Kimlik No veya Vergi No).
- CRM ayrı Supabase projesinde; Edoras'a da bağlanır ("ikisine de bağlan").
