-- Büyüme hafızasının ilk kaydı (30.12.2026). 20261230120000_crm_growth uygulandıktan SONRA bir kez, CRM veritabanında.
-- Kaynak: Meta Ads Manager (29.12, gün kesinleşmiş) ve büyüme planı raporu. 28.12'den önceki reklamlar bekleme listesine
-- gidiyordu (uygulama yoktu); kayıt oranını yanıltmamak için gün satırı DEĞİL, karar notu olarak yazılır.
insert into public.crm_growth_arms (tag, name, channel, audience, active, daily_budget_kurus, started_on, note) values
  ('meta-ig-hedef-video', 'Instagram · Hedef bölüm ve AI Koç videosu', 'instagram', 'student', true, 8000, '2026-12-29', 'Yalnız Android, 18 yaş üstü')
on conflict (tag) do nothing;
-- Kurum kampanyası iki etiket kullanır (gads-k-deneme, gads-k-yazilim) → etiketsiz; öğrenci kaydına bağlanmaz.
insert into public.crm_growth_arms (name, channel, audience, daily_budget_kurus, started_on, note)
  select 'Google · Kurum araması', 'google', 'institution', 5000, date '2026-12-22', 'Dershane yazılımı arayan kurumlar; öğrenci bütçesinden düşülür'
  where not exists (select 1 from public.crm_growth_arms where audience = 'institution' and channel = 'google');
insert into public.crm_growth_arm_days (arm_id, day, spend_kurus, impressions, clicks)
  select id, date '2026-12-29', 2868, 813, 16 from public.crm_growth_arms where tag = 'meta-ig-hedef-video'
on conflict (arm_id, day) do nothing;
insert into public.crm_growth_decisions (title, expectation, status, outcome, closed_at, created_at)
select * from (values
  ('Google öğrenci araması kapatıldı', 'Net hesaplama arayan öğrenci bekleme listesine yazılsın', 'applied', '489,61 TL, 161 tıklama, 0 kayıt. Arayanların çoğu yalnız hesap makinesi istiyordu.', timestamptz '2026-12-27 12:00+03', timestamptz '2026-12-27 12:00+03'),
  ('Eski Instagram görselleri kapatıldı', 'Bekleme listesine kayıt', 'applied', '568,51 TL, 179 tıklama, 2 kayıt (ikisi de video reklamdan, 47 tıklamada). Ucuz tıklama tek başına kayıt getirmedi.', timestamptz '2026-12-27 12:00+03', timestamptz '2026-12-27 12:00+03')
) v(title, expectation, status, outcome, closed_at, created_at)
where not exists (select 1 from public.crm_growth_decisions);
insert into public.crm_growth_decisions (arm_id, title, expectation, created_at)
select id, 'Hedef bölüm videosu yayında, günde 80 TL', '30 kayda kadar bütçe değişmez; önce kayıt başına maliyet öğrenilecek', timestamptz '2026-12-29 17:25+03'
from public.crm_growth_arms where tag = 'meta-ig-hedef-video'
  and not exists (select 1 from public.crm_growth_decisions where title = 'Hedef bölüm videosu yayında, günde 80 TL');
