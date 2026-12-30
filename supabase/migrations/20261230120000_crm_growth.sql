-- =============================================================================
-- EdorasCRM · 20261230120000 — Bireysel → Büyüme: reklamlar, günlük reklam sayıları, kararlar, modelin günlük fotoğrafı
--
-- NEREYE: CRM'in canlı veritabanı (TR, supabase-crm-db). Uygulama: YKS deposundan infra/tr/tr-migration.sh --crm <dosya>
-- (önce kuru deneme, sonra --uygula). Edoras panel veritabanına bu dosyadan hiçbir şey gitmez.
--
-- NEDEN: "Kim nereden geldi, ne kadara geldi, neye karar verdik, ne oldu" bilgisi kalıcı olsun. Kişi verisi YOK: reklam ×
-- gün toplamları, karar metinleri ve modelin toplu çıktısı. Kayıt sayıları Edoras'tan okunur, burada tutulmaz.
--
--   crm_growth_arms       reklam (kampanya). `tag` = site bağlantısındaki ?r= değeri. Silinmez, kapatılır (active = false).
--   crm_growth_arm_days   reklam × gün: harcama (kuruş), gösterim, tıklama; aynı gün yeniden girilirse üzerine yazılır.
--   crm_growth_decisions  karar günlüğü: ne yapacağız, ne bekliyoruz, modelin o anki görüşü, ne oldu.
--   crm_growth_snapshots  modelin günlük çıktısı (İstanbul günü başına bir satır, değiştirilmez).
--
-- GÜVENLİK: yalnız service_role (RLS açık, politika yok). Hafıza kalıcıdır: service_role'e de DELETE verilmez.
-- Geri almak: dosyanın sonundaki "GERİ ALMA" bloğu.
-- =============================================================================


create table if not exists public.crm_growth_arms (
  id uuid primary key default gen_random_uuid(),
  tag text,
  name text not null,
  channel text not null,
  audience text not null default 'student',
  active boolean not null default true,
  daily_budget_kurus integer not null default 0,
  started_on date,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crm_growth_arms_tag_key unique (tag),
  -- 'yok' sitenin "etiket yok" değeridir, reklam etiketi olamaz.
  constraint crm_growth_arms_tag_check check (tag is null or (tag ~ '^[a-z0-9][a-z0-9_.-]{0,59}$' and tag <> 'yok')),
  constraint crm_growth_arms_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint crm_growth_arms_channel_check check (channel in ('instagram', 'tiktok', 'google', 'youtube', 'other')),
  constraint crm_growth_arms_audience_check check (audience in ('student', 'institution')),
  constraint crm_growth_arms_budget_check check (daily_budget_kurus between 0 and 10000000),
  constraint crm_growth_arms_note_check check (note is null or char_length(note) between 1 and 1000)
);

create table if not exists public.crm_growth_arm_days (
  arm_id uuid not null references public.crm_growth_arms(id) on delete restrict,
  day date not null,
  spend_kurus integer not null,
  impressions integer not null default 0,
  clicks integer not null default 0,
  store_clicks integer,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint crm_growth_arm_days_pkey primary key (arm_id, day),
  constraint crm_growth_arm_days_day_check check (day >= date '2026-01-01'),
  constraint crm_growth_arm_days_values_check check (
    spend_kurus between 0 and 10000000
    and impressions >= 0
    and clicks >= 0
    and (store_clicks is null or store_clicks >= 0)
  )
);

create index if not exists crm_growth_arm_days_day_idx on public.crm_growth_arm_days (day desc);

create table if not exists public.crm_growth_decisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  arm_id uuid references public.crm_growth_arms(id) on delete restrict,
  title text not null,
  expectation text,
  model_snapshot jsonb,
  status text not null default 'open',
  outcome text,
  closed_at timestamptz,
  constraint crm_growth_decisions_title_check check (char_length(btrim(title)) between 1 and 200),
  constraint crm_growth_decisions_text_check check (
    (expectation is null or char_length(expectation) between 1 and 1000)
    and (outcome is null or char_length(outcome) between 1 and 1000)
  ),
  constraint crm_growth_decisions_snapshot_check check (model_snapshot is null or jsonb_typeof(model_snapshot) = 'object'),
  constraint crm_growth_decisions_status_check check (status in ('open', 'applied', 'rejected')),
  -- Açık kararın kapanış anı ve sonucu olmaz; kapanan kararın sonucu sonradan yazılabilir.
  constraint crm_growth_decisions_state_check check (
    (status = 'open' and closed_at is null and outcome is null) or (status <> 'open' and closed_at is not null)
  )
);

create index if not exists crm_growth_decisions_created_idx on public.crm_growth_decisions (created_at desc);

create table if not exists public.crm_growth_snapshots (
  day date primary key,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  constraint crm_growth_snapshots_payload_check check (jsonb_typeof(payload) = 'object')
);

drop trigger if exists crm_growth_arms_touch on public.crm_growth_arms;
create trigger crm_growth_arms_touch
  before update on public.crm_growth_arms
  for each row execute function public.crm_touch_updated_at();

drop trigger if exists crm_growth_arm_days_touch on public.crm_growth_arm_days;
create trigger crm_growth_arm_days_touch
  before update on public.crm_growth_arm_days
  for each row execute function public.crm_touch_updated_at();

comment on table public.crm_growth_arms is 'Bireysel → Büyüme: reklamlar. tag = site bağlantısındaki ?r= değeri. Silinmez, kapatılır.';
comment on table public.crm_growth_arm_days is 'Reklam × gün: harcama (kuruş), gösterim, tıklama. Elle ya da reklam panelinden yapıştırılarak girilir.';
comment on table public.crm_growth_decisions is 'Reklam kararları günlüğü: karar, beklenti, modelin o anki görüşü, sonuç.';
comment on table public.crm_growth_snapshots is 'Büyüme modelinin günlük çıktısı (İstanbul günü başına bir satır). Yalnız toplu sayı.';

alter table public.crm_growth_arms enable row level security;
alter table public.crm_growth_arm_days enable row level security;
alter table public.crm_growth_decisions enable row level security;
alter table public.crm_growth_snapshots enable row level security;

revoke all on table public.crm_growth_arms, public.crm_growth_arm_days, public.crm_growth_decisions, public.crm_growth_snapshots
  from public, anon, authenticated, service_role;
grant select, insert, update on table public.crm_growth_arms, public.crm_growth_arm_days, public.crm_growth_decisions to service_role;
grant select, insert on table public.crm_growth_snapshots to service_role;


-- =============================================================================
-- GERİ ALMA (gerekirse elle; reklam geçmişi ve kararlar SİLİNİR, önce yedek alın):
--   begin;
--   drop table if exists public.crm_growth_snapshots, public.crm_growth_decisions, public.crm_growth_arm_days, public.crm_growth_arms;
--   commit;
-- =============================================================================
