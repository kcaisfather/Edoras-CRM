# Zamanlanmış raporlar (Ayarlar → Raporlar, yalnız ADMIN)

Uçlar: `/api/reports/subscriptions/**`, `/api/reports/preview`, dağıtıcı `/api/cron/reports` (POST; Vercel Cron için GET).
Sunucu `lib/server/reports.ts`, saf kod `lib/domain/reports/{build,schedule}.ts`. DB `crm_report_subscriptions`, `crm_report_runs`.

- Alıcılar yalnız **aktif CRM personeli** (serbest e-posta yok); adres gönderim anında Auth'tan.
- 6 bölüm (+ isteğe bağlı "Bireysel özet", aşağıda): bugünün görevleri, biten / bitecek demolar, 60 gün içinde bitecek paketler, takipteki teklifler, yeni kayıtlar,
  satış toplamı (tahsilat). Dönem: günlük 1 / haftalık 7 / aylık 30 gün.
- Rol süzmesi alıcı başına (her alıcıya ayrı e-posta): CRM_AGENT'a tutar gitmez, görevlerde yalnız kendisininkiler + havuz.
- Zamanlama Europe/Istanbul duvar saati (`Intl`), haftalık ISO gün 1–7, aylık 1–28.
- Dağıtıcı: `Authorization: Bearer ${CRON_SECRET}` (yoksa 503); her abonelik gönderimden önce koşullu güncellemeyle
  "talep edilir" → en fazla bir kez; Resend `Idempotency-Key`. Çağrı başına ≤ 50 abonelik, ~40 sn; `maxDuration = 60`.
- **Vercel Cron** `vercel.json`: `0 5 * * *` (08:00 İstanbul). Hobby'de günde bir kez → abonelik saatinden sonraki ilk
  tetiklemede gider. Saatinde gönderim: Pro + `*/15 * * * *`, ya da harici zamanlayıcı / Supabase pg_cron + pg_net.
- E-posta için `RESEND_API_KEY` + `EMAIL_FROM` şart (yoksa "Şimdi gönder" ve dağıtıcı 503 `MAIL_NOT_CONFIGURED`).

## Aynı tetiklemede: reklam sayıları ve günlük öneri (30.12)

Dağıtıcı, yanıt gittikten sonra (`after`) önce `syncGrowthAdsQuietly` (reklam sayılarını panelden okur; bkz. [[individual-b2c]] "Büyüme"), sonra `saveGrowthSnapshotQuietly` çağırır: Bireysel → Büyüme önerisi `crm_growth_snapshots`'a İstanbul günü başına bir kez yazılır. Hata yutulur ve günlüğe düşer; e-posta ayarı eksikken de çalışır, rapor gönderimini bekletmez ya da bozmaz.

## "Bireysel özet" bölümü (`individualDaily`, 28.12)

Bireysel öğrenci sayıları: dün biten dönem + önceki eşit dönem (bugün yarım gün olduğu için girmez). Yalnız ADMIN alıcı, isim yazmaz. Veri yalnız bölüm istenmişse okunur; okunamazsa rapor yine gider, bölüm "Sayılar alınamadı" yazar.
⚠️ Kaydetmek için `20261228170000_crm_reports_individual_section` canlıda olmalı (`sections` kısıtı yedinci değeri kabul eder); uygulanmadan bu bölümle abonelik kaydı reddedilir, diğer her şey çalışır.
