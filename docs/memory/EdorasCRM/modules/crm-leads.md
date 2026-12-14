# CRM adayları, notlar, Satış Analizleri

Ekran: `/crm` (Adaylar), `/crm/analytics`. Uçlar: `/api/crm/leads/**`. Sunucu: `lib/server/crm-leads.ts`, `crm-notes.ts`.
DB: `crm_leads`, `crm_notes` (migration `crm_leads`).

- **Web sitesi demo / teklif talepleri (2026-12-11):** public `POST /api/public/website-leads` yalnız sunucudaki
  `WEBSITE_LEAD_INGEST_SECRET` ile kabul edilir ve IP başına oran sınırı uygular. Site sunucusu doğrulanmış formu
  buraya gönderir. Aday `EDORAS` kaynağı ve `ARANACAK` statüsüyle açılır; talep türü, kampanya kaynağı ve ek alanlar
  CRM notuna eklenir. `external_submission_id` benzersiz dizini tekrar denemede mükerrer kaydı önler (migration
  `20261211120000_crm_website_lead_intake`). Her iki Vercel projesinde sunucu env'leri eşleşmeli:
  CRM'de `WEBSITE_LEAD_INGEST_SECRET`, web sitesinde `CRM_LEAD_INGEST_SECRET` ve isteğe bağlı
  `CRM_LEAD_INGEST_URL`. Sır tarayıcıya gönderilmez.

- **Web sitesi demo / teklif talepleri (2026-12-11):** public `POST /api/public/website-leads` sadece sunucudaki
  `WEBSITE_LEAD_INGEST_SECRET` ile kabul edilir; IP başına oran sınırı vardır. Site sunucusu formu doğruladıktan sonra
  bu uca gönderir. Kayıt `EDORAS` kaynağı ve `ARANACAK` statüsüyle açılır; talep türü, kampanya kaynağı ve ek alanlar
  CRM notuna yazılır. `external_submission_id` benzersiz dizini tekrar denemede mükerrer adayı önler
  (migration `20261211120000_crm_website_lead_intake`). Web sitesi Vercel'inde de aynı sır
  `CRM_LEAD_INGEST_URL` ve `CRM_LEAD_INGEST_SECRET` olarak tanımlanır. Sır yalnız sunucu ortamında kalır.

- Liste: aşama şeridi, özet kartlar, görünümler (bekleyen demo, satış sürecinde, bakiyesi olanlar, demo bitti, yeni kayıtlar,
  olası mükerrer), kaynak süzgeci (`?source=`; "Tümü" menüsünde Görünümler / Durumlar / Kaynaklar tek seçim), ekle (`CrmAddModal`, sağdan panel; Türkiye / İstanbul varsayılan), CSV, toplu işlem (`/api/crm/leads/batch`: durum / sorumlu / sil; satır seçimi masaüstü tablo + mobil kart; başka modülün toplu düğmesi `renderBulkActions` yuvasıyla — "Seçilenleri soğuk listeye taşı").
- Satır arayüzü: **StatusDropdown** (satır içi statü; `lib/domain/crm/status-change.ts` + `features/crm/useLeadStatusUpdate.ts`, aynı PATCH ucu — Teklif verildi: sonraki arama + teklif tutarı ZORUNLU (> 0, temsilci de girer), Satış olmadı: kayıp nedeni ZORUNLU (satır içi pencerede; formda hâlâ "Belirtilmedi" olabilir) + sonraki arama, Satış oldu: **satış penceresi** (`LeadSaleDialog`) + devir notu; basit statülerde ~5 sn "Geri al"; kayıp ayrıntısı, satış tarihi, offer_by/sold_by sunucuda), tek **İşlemler** menüsü (`CrmRowActionsMenu`: Düzenle, Not, Görev ata, Arama listesine ekle, Soğuk listeye taşı (müşteri değilse), Tahsilat, Fatura kes, Anket gönder, İletişim, Demo aç / Kuruma bağla, Şikâyet), **aday paneli** (`CrmLeadSheet`, sağdan, doğrudan düzenleme: satıra tıklama ya da "Düzenle" → `?lead=`; ayrı düzenleme penceresi yok; form `crm-edit/*`, salt okunur bölümler `lead-sheet/*`; kaydedilmemiş değişiklikle kapatınca onay).
- Notlar: şikâyet (`SIKAYET`), devir, program etiketi.
- Adaydan **demo aç** (`/api/crm/leads/{id}/demo` → aynı demo akışı, [institutions-demo.md](institutions-demo.md)) ya da
  var olan Edoras kurumuna **bağla** (`/link`; bir kuruma en fazla bir aday — kısmi benzersiz dizin).
- Tahsilat = bağlı kurumun `crm_payments`'ı (`/collections`); kurum ayrıntısında "CRM adayı" kartı; Ana sayfada açık alacak.
- Kurallar: en az kurum adı ya da yetkili adı; telefon E.164; sonraki arama tarihi `FOLLOW_UP_STATUSES`'ta (Aranacak,
  Ulaşılamadı, Teklif verildi, Takipte, Satış olmadı — ekleme formunda da), diğer statülere geçince silinir; kayıp nedeni (12'li ortak küme: PRICE, BUDGET_NOT_APPROVED,
  NOT_USED, SEASON_ENDED, TEAM_DISBANDED, COACH_LEFT_CLUB, COMPETITOR, MISSING_FEATURE_TECH, DISSATISFIED,
  NOT_DECISION_MAKER, UNREACHABLE, OTHER) ve kayıp ayrıntısı (`lost_note`, `competitor` yalnız COMPETITOR'da,
  `recall_at`) yalnız "Satış olmadı"da — çıkınca sunucu ve görev tamamlama hepsini temizler
  (`lib/domain/crm/loss-detail.ts`); satış tarihi yalnız "Satış oldu"da; tutarlar ≥ 0 (CRM_AGENT'a boşaltılır).
- Aktörler: statü TEKLIF_VERILDI / SATIS_OLDU'ya geçince sunucu oturumdaki personeli `offer_by` / `sold_by`'a yazar
  (gövdeden okunmaz; `crm_leads_actor` tetikleyicisi görev tamamlama gibi SQL yollarını da `updated_by`'dan doldurur,
  satıştan çıkınca `sold_by` silinir). DTO `offerBy/offerByName/soldBy/soldByName`; detayda "Teklifi veren / Satışı yapan".
- "Soğuk listeye taşı" — aday paneli, satır menüsü ve toplu (aday "Satış olmadı" olur, silinmez) →
  [cold-lists-import.md](cold-lists-import.md). Soğuk listeden "Sıcağa taşı" Adaylar'a `?lead=<id>` ile döner.
- İçe aktarma: Adaylar → "İçe aktar" (sunucu `dryRun` raporu, sonra onay) → [cold-lists-import.md](cold-lists-import.md).
- Satış Analizleri: satış hunisi, aylık / müşteri kırılımları.
- **Teklif / satış kuralları (kurucu, 2026-10-05):** teklif verildiyse teklif tutarı, satışta satış tutarı + firma / fatura
  bilgileri zorunlu; satış kaydedilince hesap aynı adımda açılır. Satış yalnız `POST /api/crm/leads/{id}/sale`
  (`recordLeadSale`, her personel): aday bağlı değilse Edoras'ta yeni kurum + kurum yöneticisi (demo zinciri, işlem kaydı
  `PAID_ACCOUNT_CREATED`, geçici şifre bir kez), kayıtsız kurum → DEMO kayıt + ücretliye geçiş (bu iki yolda demo süresi
  seçilmez: teknik bitiş başlangıç + 1 gün, `saleDemoEndDate` — kayıt aynı zincirde ücretliye geçer), DEMO → ücretliye geçiş
  (lisans = satış tutarı, bugünden 1 yıl), ücretli → yalnız fatura profili (lisansa dokunulmaz). PATCH / yeni aday ile
  "Satış oldu"ya geçilemez (409 `SALE_ACCOUNT_REQUIRED`). Temsilci yalnız teklife geçerken teklif tutarını yazar (EK-3
  istisnası). Görev tamamlamada Teklif / Satış seçilemez. Tabloda satış yoksa teklif tutarı ("teklif" etiketiyle).
  Kural tek kaynak `lib/domain/crm/sale.ts` + `form.ts → leadFormRuleErrors`; DB: `20261005170000_crm_lead_sale_rules`.

## Detaylı filtre (12.10)

- Araç satırında "Filtreler" düğmesi (yalnız liste görünümünde; Yeni kayıtlar / Olası mükerrer'de yok) → altında panel
  (varsayılan kapalı) + panel kapalıyken de görünen etkin süzgeç çipleri ("İl: Edirne"). Hepsi URL'de, birbirleriyle ve
  durum / kaynak / sorumlu / dönem / aramayla VE ile birleşir; değişince `page` sıfırlanır, il değişince ilçe silinir.
- URL: `city`, `district` (tam eşleşme, Türkçe harf / büyük-küçük farkı yok), `phone` (rakamlar; "0532 123" ↔ E.164),
  `email`, `org` (aday kurum adı ya da bağlı Edoras kurumunun adı), `contact` ("ad soyad"), `program` (`erken` /
  `yillik`), `follow` (`overdue` / `today` / `week` = bugün + 6 gün / `none`; Türkiye takvim günü), `lost` (kayıp
  nedeni kodu), `hasPhone` / `hasEmail` / `linked` (institutionId) / `complaint` (şikâyet kaydı) = `yes` | `no`.
- Mantık: `lib/domain/crm/signals.ts → filterLeadsClient` (`ClientLeadFilter` yeni alanları, `followUpMatches`);
  URL ↔ süzgeç ve seçenekler (iller, seçili ilin ilçeleri, verideki program / kayıp nedenleri) `lib/domain/crm/detail-filter.ts`;
  kanca `features/crm/hooks.ts` (`detailFilters`, `setDetailFilter`, `clearDetailFilters`, `detailActiveCount`, `detailOptions`);
  arayüz `features/crm/components/CrmDetailFilters.tsx` (ortak yapı taşları `components/list/filter-panel.tsx`,
  eşleştirme `lib/utils/filter-match.ts` — Soğuk listeler de aynılarını kullanır). Etkin süzgeç özet kartlarını (`hasFilter`)
  ve CSV dışa aktarmayı da süzer. Metinler `crm.list.filters.*` + ortak `list.filters.*`.
