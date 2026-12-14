-- =============================================================================
-- EdorasCRM · 20261201120000 — Soru havuzu: sorunun zorluğu (`difficulty`: easy | medium | hard)
--
-- NEREYE: CRM'in canlı veritabanı (TR, supabase-crm-db). Uygulama: infra/tr/tr-migration.sh --crm <dosya>.
--
-- NEDEN: Mini Test'e kolay / orta / zor seçimi hazırlığı. Değer TAHMİNDİR: üretici (dil modeli soruları) ya da gece
-- ön incelemesi (Haiku) yazar, yönetici onayda değiştirebilir; onayda panelin `mini_test_questions.difficulty`
-- sütununa (panel migration 446) taşınır. Boş (NULL) = henüz etiketsiz.
--
-- MEVCUT SATIRLAR: dil modeli sorularının üretimde verdiği 1–5 puanı (body.meta.params.zorluk) ücretsiz taşınır:
-- 1–2 kolay, 3 orta, 4–5 zor. Kodla üretilenlerde (AIG) puan yoktur, boş kalır.
--
-- SIRA: panel 446 → bu dosya → CRM deploy'u → üretici.
--
-- Geri almak: dosyanın sonundaki "GERİ ALMA" bloğu.
-- =============================================================================

alter table public.crm_question_pool add column if not exists difficulty text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'crm_question_pool_difficulty_check') then
    alter table public.crm_question_pool
      add constraint crm_question_pool_difficulty_check check (difficulty in ('easy', 'medium', 'hard'));
  end if;
end $$;

update public.crm_question_pool
set difficulty = case
    when (body #>> '{meta,params,zorluk}')::numeric <= 2 then 'easy'
    when (body #>> '{meta,params,zorluk}')::numeric < 4 then 'medium'
    else 'hard'
  end
where difficulty is null
  and jsonb_typeof(body #> '{meta,params,zorluk}') = 'number'
  and (body #>> '{meta,params,zorluk}')::numeric between 1 and 5;

comment on column public.crm_question_pool.difficulty is
  'Tahmini zorluk (easy | medium | hard). Üretici ya da ön inceleme yazar, yönetici onayda değiştirir.';

-- -----------------------------------------------------------------------------
-- GERİ ALMA (önce CRM kodunu difficulty okumayan sürüme döndür):
--   alter table public.crm_question_pool drop constraint if exists crm_question_pool_difficulty_check;
--   alter table public.crm_question_pool drop column if exists difficulty;
-- -----------------------------------------------------------------------------
