# EdorasCRM hafızası — dizin

Edoras'ın şirket içi paneli (kurum / demo / lisans / ödeme / CRM / satış / analiz). DeepSportAdmin'den kopyalanıp
Supabase'e taşındı. Bu klasör ajanlar ve ekip için **modüler hafızadır**: her dosya tek konu, kısa, kod yerine
"neden + nerede". Ayrıntılı kullanım `README.md`'de; ajan kuralları `CLAUDE.md`'de.

> Güncelleme kuralı: bir modülde davranış / kural / env değişince ilgili dosyayı aynı commit'te güncelle, tarih yaz
> (`YYYY-MM-DD`). Yeni modül → `modules/<ad>.md` + bu dizine bir satır.

> ⚠️ Canlı CRM 29.10.2026'dan beri Türkiye'de (`tr-crm.edorasapp.ai`): aşağıdaki Vercel ve Cloud bilgileri geçmiş kayıttır, güncel yol `CLAUDE.md` başındaki uyarıda.

## Durum (2026-10-01)

- Repo: `C:\Users\erenn\Desktop\Edoras-CRM` → GitHub `kcaisfather/Edoras-CRM`, dal `main`. (Eski `Desktop\EdorasCRM`
  klasörü artık kullanılmıyor; geçmiş buraya taşındı.)
- DeepSport CRM'inin taşınabilir bütün modülleri taşındı; son açık iş olan Paraşüt istemcisi yazıldı (canlı hesapla
  henüz denenmedi).
- CRM projesine 10 migration'ın hepsi uygulandı (son: `crm_invoice_provider_refs`, 2026-10-01).
- Bağlantı kontrolü (2026-10-01): CRM projesi 20 tablo OK, anon anahtarı tablolara erişemiyor (RLS), Edoras canlı okuma OK.
- **Demo açma canlıda hiç çalıştırılmadı** (işlem kaydında `DEMO_CREATED` yok). Şema uyumu salt okunur doğrulandı.
- Vercel: `https://edorascrm.vercel.app` (Kamil projects / `edorascrm`), production env'leri eklendi; Resend ve Paraşüt
  anahtarları henüz yok → [reference/deploy-vercel.md](reference/deploy-vercel.md).

## Çekirdek

- Mimari, iki veritabanı, istek akışı → [architecture.md](architecture.md)
- CRM tabloları, migration listesi, Edoras'ta dokunulan tablolar → [data-model.md](data-model.md)
- Roller, yetki, finansal maskeleme, herkese açık / cron yolları → [auth.md](auth.md)
- Kod kalıpları ve konvansiyonlar (route, requireStaff, dbError, audit, compensator, test) → [patterns.md](patterns.md)

## Modüller (`modules/`)

- Kurumlar, demo açma ve kurum yöneticisi hesapları (Edoras'a yazar), lisans, ödeme, fatura profili → [modules/institutions-demo.md](modules/institutions-demo.md)
- CRM adayları, notlar, Satış Analizleri → [modules/crm-leads.md](modules/crm-leads.md)
- Görevler + kural motoru (zamanlayıcısız türetme) → [modules/tasks-rules.md](modules/tasks-rules.md)
- Soğuk listeler + Excel/CSV içe aktarma → [modules/cold-lists-import.md](modules/cold-lists-import.md)
- Anketler (NPS/memnuniyet, herkese açık `/s/[token]`) → [modules/surveys.md](modules/surveys.md)
- Satış ve faturalar (Ödeme Geçmişi, Faturalar, **Paraşüt**) → [modules/sales-invoices.md](modules/sales-invoices.md)
- Müşteri analizleri (Edoras kullanım sinyalleri) → [modules/growth-analytics.md](modules/growth-analytics.md)
- Aktivite geçmişi + Maliyetler → [modules/activity-costs.md](modules/activity-costs.md)
- Zamanlanmış raporlar (cron) → [modules/reports.md](modules/reports.md)
- Soru havuzu onayı → panel Mini Test/Düello; sorunun sınavı `program` üretimde, eşleştirme önce sınava bakar (2026-11-11) → [modules/question-pool.md](modules/question-pool.md)
- Ayarlar ve ekip (personel, iç kurumlar, hata kaydı, KVKK) → [modules/settings-team.md](modules/settings-team.md)
- **Bireysel (B2C, 2026-11-19, commit'siz):** Kampanya kodları (Edoras `campaign_codes`'a yazar) + Kanal raporu (kayıtları
  kim getirdi) + Web ödemeleri (AI Koç, muhasebe Excel'i, "İade edildi" işareti, mağazaya devredilen ödemede önerilen iade)
  + aynı sayfada salt okunur "Mağaza abonelikleri" sekmesi (2026-11-20) + **Kullanıcı ara** (G9, 2026-11-20: tek hesabın
  kartı; "Mağazadan yeniden çek" / "Hesabı sil" panelin bireysel sunucusuna HTTP — env `EDORAS_INDIVIDUAL_URL` +
  `EDORAS_CRM_INTERNAL_SECRET`) + **Kurum öder AI Koç** (görev 92, 2026-12-01: kurum başı aylık sayım + fatura tutarı,
  salt okuma; `ai_coach_school` yalnız YKS okulunda açılır — Edoras 448 UYGULANMADI); yalnız ADMIN; ⚠️ panel migration 418 / 420 / 421 uygulanmadan ekranlar canlıda açılmaz
  (Kullanıcı ara açılır, eksik alanları gizler) + **Büyüme** (30.12 yayında: kayıt hunisi, kaynaklar, reklam harcaması,
  bütçe önerisi, karar günlüğü; reklam sayıları otomatik okunur — `20261230150000_crm_growth_auto` bekliyor) → [modules/individual-b2c.md](modules/individual-b2c.md)
- **Yönetim (KCA Panel ortak verisi, 2026-10-14):** Yönetim Görevleri, Network, Toplantı Notları — KCA Panel'in Turso
  veritabanı, yalnız Edoras etiketli → [modules/management-kca.md](modules/management-kca.md)

## Referans (`reference/`)

- Vercel dağıtımı ve ortam değişkenleri (tam liste) → [reference/deploy-vercel.md](reference/deploy-vercel.md)
- Dış entegrasyonlar: Edoras DB, Paraşüt, Resend → [reference/integrations.md](reference/integrations.md)
- Kurucu kararları + DeepSport'tan bilerek bırakılanlar → [reference/decisions.md](reference/decisions.md)
- Runbook: migration uygula, personel ekle, test, sorun giderme → [reference/runbooks.md](reference/runbooks.md)
