-- =============================================================================
-- EdorasCRM · 20261230150000 — Bireysel → Büyüme: reklam sayıları elle girilmez, reklam hesaplarından okunur
--
-- NEREYE: CRM'in canlı veritabanı (TR, supabase-crm-db). Uygulama: YKS deposundan infra/tr/tr-migration.sh --crm <dosya>
-- (önce kuru deneme, sonra --uygula). Edoras panel veritabanına bu dosyadan hiçbir şey gitmez.
--
-- NEDEN: rapor zamanlayıcısı her turda panelin bireysel sunucusundan Meta ve Google sayılarını alır. Okunan reklamın
-- hangi kayda yazılacağı kalıcı olsun ve ekranda "son okuma ne zaman, hangi ağ okunamadı" görünsün.
--
--   crm_growth_arms.external_id  reklam hesabındaki kimlik ('meta:123' reklam, 'google:456' kampanya). NULL = elle eklenen.
--   crm_growth_arms.link_tags    reklamın bağlantılarındaki ?r= değerleri (şimdikiler önce, eskiler sonra). `tag` kullanıcınındır.
--   crm_growth_sync              ağ başına tek satır: son durum, son deneme, son başarılı okuma.
--
-- Kod bu dosyadan önce de çalışır (sayılar elle girilir). GÜVENLİK: yalnız service_role; DELETE verilmez.
-- Geri almak: dosyanın sonundaki "GERİ ALMA" bloğu.
-- =============================================================================


alter table public.crm_growth_arms
  add column if not exists external_id text,
  add column if not exists link_tags text[] not null default '{}';

alter table public.crm_growth_arms
  drop constraint if exists crm_growth_arms_external_id_key,
  drop constraint if exists crm_growth_arms_external_id_check,
  drop constraint if exists crm_growth_arms_link_tags_check;
alter table public.crm_growth_arms
  add constraint crm_growth_arms_external_id_key unique (external_id),
  add constraint crm_growth_arms_external_id_check check (external_id is null or external_id ~ '^(meta|google):[A-Za-z0-9_-]{1,72}$'),
  add constraint crm_growth_arms_link_tags_check check (cardinality(link_tags) <= 50 and array_position(link_tags, null) is null);

create table if not exists public.crm_growth_sync (
  network text primary key,
  state text not null,
  checked_at timestamptz not null default now(),
  ok_at timestamptz,
  constraint crm_growth_sync_network_check check (network in ('meta', 'google')),
  constraint crm_growth_sync_state_check check (state in ('ok', 'not_configured', 'unauthorized', 'unavailable')),
  constraint crm_growth_sync_ok_check check (state <> 'ok' or ok_at is not null)
);

comment on column public.crm_growth_arms.external_id is 'Reklam hesabındaki kimlik (meta:<reklam> / google:<kampanya>). NULL = elle eklenen reklam.';
comment on column public.crm_growth_arms.link_tags is 'Reklamın bağlantılarındaki ?r= değerleri; eşitleme yazar, eskiler silinmez. tag alanı kullanıcınındır.';
comment on table public.crm_growth_arm_days is 'Reklam × gün: harcama (kuruş), gösterim, tıklama. Reklam hesabından okunur; elle eklenen reklamda kullanıcı girer.';
comment on table public.crm_growth_sync is 'Reklam sayılarının otomatik okunması: ağ başına son durum ve son başarılı okuma.';

alter table public.crm_growth_sync enable row level security;
revoke all on table public.crm_growth_sync from public, anon, authenticated, service_role;
grant select, insert, update on table public.crm_growth_sync to service_role;


-- =============================================================================
-- GERİ ALMA (gerekirse elle; reklam ve gün satırları kalır, hangi reklamdan okunduğu bilgisi silinir):
--   begin;
--   drop table if exists public.crm_growth_sync;
--   alter table public.crm_growth_arms drop column if exists external_id, drop column if exists link_tags;
--   commit;
-- =============================================================================
