# Soru havuzu (Mini Test / Düello soru onayı)

Gece üreticisi (`edoras-soru-havuzu`) soru partisini CRM'e gönderir (`crm_question_pool`); CRM'de onaylanan soru panelin
`mini_test_questions` tablosuna yazılır (`lib/server/question-pool.ts`, `lib/server/edoras.ts`), "Onayı geri al" panelde
`active=false` yapar. Panel tarafı: YKS deposu `docs/memory/YKS/modules/mini-test.md` + `duel.md`.

## Sınav alanı `program` (yks | lgs) — 2026-11-11, plan Ls7nGsrd F4.1 adım 1

- **Üretimde belirlenir, CRM tahmin etmez.** Ingest şemasında (`lib/domain/question-pool/schemas.ts`) `program`
  ZORUNLU: eksik gelen parti 400 ile düşer. Tanım `QUESTION_PROGRAMS` (`rules.ts`).
- **Eşleştirme önce sınava bakar** (`objective-match.ts matchPoolObjective(subject, candidates, program)`): adayın
  programı MEB listesinin adından (`programFromMebList`), konu kazanımında kategoriden, yayıncı kazanımında sınıf
  düzeyinden / ders önekinden (`programFromPublisher`; 9–12/TYT/AYT/YDT/Mezun → yks, 1–8/LGS → lgs) çıkar.
  Programı bilinmeyen aday ELENMEZ. Ders anahtarı "LGS " önekini de atar.
- Onay programı panele aynen taşır (panel migration 384 `mini_test_questions.program`, NOT NULL). ÖSYM kod eşlemesi
  yalnız `yks` sorusuna uygulanır. Onay ekranında YKS/LGS etiketi (`QuestionPoolReview.tsx`).
- Migration `20261111120000_crm_question_pool_program.sql`: 11.11'de canlıdaki 233 satırın hepsi YKS üreticisinden →
  `'yks'` ile doldurulur, sonra NOT NULL + check. Varsayılan YOK.

## İtirazlar sekmesi (17.11, YAYINDA — CRM b12bbe6; panel migration 398 TR'de canlı)
Panel migration 398 `mini_test_question_objections` (öğrenci mobilde "İtiraz et"). CRM yalnız okur/kapatır: `listEdorasOpenQuestionObjections` + `closeEdorasQuestionObjections` + `getEdorasQuestionCrmId` (`lib/server/edoras.ts`), saf toplama `lib/domain/question-pool/objections.ts`, uçlar `GET /api/question-pool/objections` ve `POST …/objections/[questionId]` `{action: revoke|resolve|dismiss}`, ekran `features/question-pool/QuestionObjections.tsx` (Soru onayı'nda "İtirazlar" sekmesi). Soru OTOMATİK GİZLENMEZ; `revoke` = mevcut `revokeQuestionApproval` + itirazları ÇÖZÜLDÜ say. Öğrenci kimliği CRM'e gelmez. Panel migration 398 uygulanmadan sekme boş/hata verir (tablo yok).

## Sorunun konusu — elle seçim (04.12; migration YOK)
Panel konuyu (`mini_test_questions.topic_id`, panel migration 478) kazanımın konu bağından kendisi seçer; kazanım birden çok
farklı adlı konuya bağlıysa (edebiyatta dönemler) boş kalır → AI Koç'a yazılmaz, konu testinde çıkmaz (04.12: aktif 388 YKS
sorusunun 87'si). "Onaylananlar → Konusuz" süzgeci bu soruları panelden listeler (`?status=approved&topic=none`); kartta
"Konu: …" / "Konusuz" etiketi; "Konu seç" → `GET/PUT /api/question-pool/[id]/topic` (kazanımın bağlı konuları önce, sonra ortak
TYT/AYT kataloğu, `lib/domain/question-pool/topic-choice.ts`). Seçim YALNIZ panelde saklanır; yeniden onay `topic_id`
göndermediği için korunur, kazanım değişirse panel tetikleyicisi yeniden hesaplar, panelde `refresh_mini_test_topics(true)` ezer.
Denetim kaydı `QUESTION_TOPIC_SET` (yeni + önceki konu). Yalnız YKS + panelde satırı olan onaylı soru. Sorgular yerel PostgREST'te
sınandı; tarayıcı turu yapılmadı.

## Kalıp sorusunun konusu + aktarılamayanları yeniden deneme (24.12; migration YOK)
Neden: 04.12'de dondurulan kod → konu listesi (`AIG_TOPIC_MAP`, 109 kod) sonradan eklenen kalıpları bilmiyordu, ders
çözümü de (`resolvePoolSubject`) felsefe grubu, Tarih-1/2, Coğrafya-1/2 ve ÖSYM dersli Maarif kodlarını (MAT.9.1.3)
tanımıyordu → 24.12'de 99 kodun 416 sorusu Haiku onayına rağmen panele gidemedi; elle onaylanan 32 soru da panelde yoktu.
- Konu artık `aigTopicId(code, model)` ile bulunur (`lib/domain/question-pool/aig-topic-map.ts`): kalıp istisnası →
  dondurulmuş liste → Maarif kodu tablosu → felsefe grubu (`AYT.MANTIK.K1185`: K'den sonraki sayı konu kimliği, 1163–1185)
  → ÜNİTE tablosu (kodun ilk üç parçası, 210 ünite; üreticinin `aig/units.ts` tablosuyla aynı kaynak). Aynı üniteye yeni
  kod eklenince CRM'de değişiklik gerekmez; YENİ ünite / yeni Maarif kodu için tabloya satır eklenir.
- Maarif kodlu kalıp panelde gerçek kazanıma bağlanır (`learning_objectives`); kazanımın birden çok konu bağı olduğu için
  panel kuralı konuyu boş bırakırdı → konu tablodan ayrıca yazılır. ÖSYM kazanım listesinden (`OSYM_OBJECTIVE_MAP`) gelen
  eşleşmede konu yine panelin bağından gelir.
- Felsefe grubunun dördü de panele "Felsefe" ders adıyla yazılır (panelin düello alan süzgeci yalnız bu adı tanır);
  hangi dersin sorusu olduğunu konu söyler.
- Geometri kodları (`TYT.GEO.*`, `AYT.GEO.*`) panele "Matematik", Din Kültürü kodları (`TYT.DIN.*`) "Din Kültürü ve Ahlak
  Bilgisi" ders adıyla yazılır (24.12 akşam; üretici boş konular için 101 kalıp ekledi, `edoras-soru-havuzu` `ce2046e`).
  Kod ailesine YENİ ders kısaltması eklenince `CODE_SUBJECTS`'e satır eklenmezse soru "aktarılamayan" olarak bekler.
- Gece ön incelemesi bir soruya yalnız bir kez baktığı için tablo büyüyünce birikmiş sorular kendiliğinden akmaz:
  "Bekleyenler → Aktarılamayanları yeniden dene" (`POST /api/question-pool/retry-transfer`, ADMIN; 40'lık parçalarla,
  `next` boşalana dek). Onaylı ama panelde satırı olmayan soru yalnız aktarılır; bekleyen KALIP sorusu gece kuralıyla
  (ONAY + eşik + bayrak + mekanik kontrol) onaylanır. Onaylanmayanlar: dil modeli sorusu, panelde satırı olan (onayı geri
  alınmış), bir yöneticinin geri aldığı ya da düzelttiği soru, konusu bilinmeyen kod (YDT). Kurallar
  `lib/domain/question-pool/transfer-retry.ts`; işlem kaydı `QUESTION_TRANSFER_RETRIED` (yalnız sayılar).

## Önceki kökler ucu (04.12)
`GET /api/cron/question-pool?objective_codes=a,b` (CRON_SECRET): verilen kodlardaki bekleyen + onaylı LLM soru kökleri (kod başına
en yeni 20, en çok 20 kod, kök 400 karakter; şık/anahtar YOK). Üretici (`edoras-soru-havuzu` `llm/existing.ts`) aynı kazanımın
ikinci gecesinde bunları modele "tekrar etme" diye verir. Eski CRM'de uç yok → üretici 405'i yutar, bugünkü gibi üretir.

## Yayın sırası (program)

1. Üretici push (program gönderen sürüm; eski CRM fazla alanı yok sayar).
2. Panel `384_mini_test_question_program.sql` (TR, `infra/tr/tr-migration.sh <dosya> --uygula`).
3. Bu deponun migration'ı (`infra/tr/tr-migration.sh --crm <dosya> --uygula`).
4. CRM push `main` + `kamil`, panel push `main` + `Kamil`.

2–4 arka arkaya: 384'ten sonra eski CRM'in onayı (program göndermeden yazar) panelde NOT NULL'a takılır.

## Haiku ön inceleme (17.11, soru + bilgi kartı destesi ortak)
- Uçlar: `GET|POST /api/cron/question-pool/review` ve `/api/cron/flashcard-pool/review` (Bearer `CRON_SECRET`). GET = `status=PENDING and ai_reviewed_at is null` (en eski önce, `?limit=`); POST = `{model, results:[{id, verdict ONAY|RED|BELIRSIZ, confidence 0..1, reason}]}` (≤200; gece işi 25'erli yollar: her satır panel aktarımı yapabilir, 60 sn sınırı).
- Satıra yazılan: `ai_verdict/ai_confidence/ai_reason/ai_model/ai_reviewed_at`; denetlenen satır bir daha çekilmez (POST `ai_reviewed_at is null` ister, idempotent). Arayüzde `features/ai-review` `AiReviewBadge`.
- Otomatik karar (varsayılan KAPALI, CRM ortam bayrakları): `AI_REVIEW_AUTO_REJECT=1`, `AI_REVIEW_AUTO_APPROVE=1`, eşik `AI_REVIEW_MIN_CONFIDENCE` (0.9). Saf kural `lib/domain/ai-review/rules.ts`. Karar çekirdeği `decideCore(actor)`: insan = `reviewed_by` dolu, Haiku = `reviewed_by` BOŞ + `auto_reviewed=true` (migration `20261117120000` kısıtı gevşetti: ya insan ya otomatik). Audit: `recordSystemAudit(…, "Haiku ön inceleme")`. Otomatik onay panele GEÇMEZ ise (kazanım eşleşmedi) geri alınıp insana bırakılır.
- Süzgeç + gerekçe kutusu (17.11, 490636e): `AiReviewBadge/AiReviewNote/AiReviewFilterBar`, sayaçlar `lib/server/ai-review-counts.ts`, süzgeç `parseAiFilter` (`rules.ts`), uçlar `?ai=` + `?summary=1`. RED incelemesi: sorularda Haiku LLM üretiminde 6/6 haklı, AIG'de 0/4; destelerde 18'in ~6'sı gerçek ret, kalanı tek kart sorunu. Karar: otomatik RED yalnız LLM sorulara (`questionAutoRejectEligible`), desteye hiç (`DECK_AUTO_REJECT_ALLOWED=false`); `autoAction(item, flags, allowReject)`.
- Mekanik kontrol (22.12): `lib/domain/question-pool/auto-check.ts` `questionAutoCheckIssues` — açıklamada şık harfi/sırası, modelin kendi notu, ekranda bozuk çıkacak formül, yabancı harf, aynı şık. Sorun varsa ONAY satıra BELIRSIZ + "Otomatik kontrol: …" yazılır (`withAutoCheck`), kendiliğinden onaylanmaz; insan onayı engellenmez. Yanlış bilgi ve yazım hatasını YAKALAMAZ. Tanınan formül komutları panelin `lib/math-text.ts` listesinin kopyası.
- Formül ağırlıklı ders desteleri (Matematik/Geometri/Fizik/Kimya) otomatik karar almaz. Onayı geri alma (`revoke`) otomatik onaylar için de çalışır (`auto_reviewed` sıfırlanır).

## Soru düzeltme (22.12)
`PUT /api/question-pool/[id]/body` (ADMIN; `stem`, `options`, `key`, `explanation`) yalnız BEKLEYEN soruyu değiştirir; ekranda
"Bekleyenler → Düzelt" (`features/question-pool/QuestionEditor.tsx`). Onaylı soru: "Onayı geri al" → düzelt → onayla; panel satırı
aynı kimlikle güncellenir, elle seçilmiş konu korunur. `content_hash` yeniden hesaplanır (aynısı varsa 409 `QUESTION_DUPLICATE`);
şık ya da cevap değişirse `meta.option_origins` düşer. Haiku rozeti BİLEREK silinmez: silinirse gece kendiliğinden onaylanabilir.
İşlem kaydı `QUESTION_EDITED` (yalnız alan adları). Formdaki uyarı `questionAutoCheckIssues`; kaydı engellemez.
