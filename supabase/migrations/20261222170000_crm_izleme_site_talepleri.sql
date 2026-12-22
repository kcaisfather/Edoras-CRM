-- Grafana (db-1, "edoras-izleme") için CRM özet fonksiyonları: web sitesinden gelen demo / teklif talepleri.
-- YALNIZ EdorasCRM veritabanı (supabase-crm-db). Panel tarafındaki eşi: YKS deposu, migration 345.
--
-- KVKK sınırı 345 ile aynı: `edoras_izleme` hiçbir tabloyu okuyamaz, yalnız bu şemadaki fonksiyonları çalıştırır.
-- Ad, telefon, e-posta, mesaj metni DÖNMEZ. Kurum adı da dönmez: 345'te kurum adı bizim açtığımız kayıttı, burada
-- herkese açık formdaki serbest metin (şahıs adı yazılabilir). Kim olduğu CRM'de görülür.
--
-- "Site talebi" = external_submission_id dolu aday (POST /api/public/website-leads). Talep türü ve reklam kaynağı o ucun
-- yazdığı nottan okunur ("Web sitesi demo talebi" / "Kampanya kaynağı: …"); not metninin geri kalanı dönmez.
-- Parola burada YOK: rol NOLOGIN doğar, girişi kurulum betiği açar.

create schema if not exists izleme;
revoke all on schema izleme from public;
comment on schema izleme is 'Grafana (db-1) özet fonksiyonları; kişisel veri döndürmez';

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'edoras_izleme') then
    create role edoras_izleme nologin noinherit connection limit 5;
  end if;
end
$$;
comment on role edoras_izleme is 'Grafana (db-1) — yalnız izleme şemasındaki fonksiyonlar';
alter role edoras_izleme set default_transaction_read_only = on;
alter role edoras_izleme set statement_timeout = '15s';
alter role edoras_izleme set lock_timeout = '2s';
alter role edoras_izleme set idle_in_transaction_session_timeout = '60s';
grant usage on schema izleme to edoras_izleme;

-- Talep başına bir satır, yalnız kişisel olmayan alanlar. Kaynak sitedeki `?r=` etiketidir; ziyaretçi değiştirebildiği
-- için yalnız beklenen harf kümesi geçer, uymayan değer 'diğer' olur.
create or replace function izleme.site_talepleri(bas timestamptz, bitis timestamptz)
returns table (geldi timestamptz, tur text, kaynak text, durum text, bekleme_saat double precision)
language sql
stable
security definer
set search_path = ''
as $$
  select l.created_at,
         case when n.content like 'Web sitesi fiyat teklifi talebi%' then 'Fiyat teklifi'
              when n.content like 'Web sitesi demo talebi%' then 'Demo'
              else 'Bilinmiyor' end,
         case when k.etiket is null or k.etiket = 'dogrudan' then 'doğrudan'
              when k.etiket ~ '^[a-zA-Z0-9_.:-]{1,60}$' and k.etiket !~ '[0-9]{7,}' then k.etiket
              else 'diğer' end,
         case l.status
           when 'ARANACAK' then 'Aranacak'
           when 'ULASILAMADI' then 'Ulaşılamadı'
           when 'RANDEVU_PLANLANDI' then 'Randevu planlandı'
           when 'DEMO_TANIMLANDI' then 'Demo tanımlandı'
           when 'TEKLIF_VERILDI' then 'Teklif verildi'
           when 'SATIS_OLDU' then 'Satış oldu'
           when 'OLUMSUZ' then 'Satış olmadı'
           when 'TAKIPTE' then 'Takipte'
           else l.status end,
         case when l.status = 'ARANACAK' then extract(epoch from now() - l.created_at) / 3600 end::double precision
    from public.crm_leads l
    left join lateral (
      select c.content
        from public.crm_notes c
       where c.lead_id = l.id and c.author_id is null and c.author_name = 'Web sitesi'
       order by c.created_at
       limit 1
    ) n on true
    -- Mesaj notun SON alanı ve çok satırlı olabilir → kaynak yalnız mesajdan önceki bölümde aranır.
    left join lateral (
      select btrim(substring(split_part(n.content, E'\nMesaj: ', 1) from E'\nKampanya kaynağı: ([^\n]*)')) as etiket
    ) k on true
   where l.external_submission_id is not null
     and l.created_at >= greatest(bas, bitis - interval '366 days') and l.created_at < bitis
   order by l.created_at desc
   limit 500
$$;

create or replace function izleme.site_talep_anlik()
returns table (bugun bigint, son_7g bigint, son_30g bigint, aranmayi_bekleyen bigint, en_eski_bekleyen_saat double precision)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) filter (where created_at >= date_trunc('day', now(), 'Europe/Istanbul')),
         count(*) filter (where created_at >= now() - interval '7 days'),
         count(*) filter (where created_at >= now() - interval '30 days'),
         count(*) filter (where status = 'ARANACAK'),
         coalesce(extract(epoch from now() - min(created_at) filter (where status = 'ARANACAK')) / 3600, 0)::double precision
    from public.crm_leads
   where external_submission_id is not null
$$;

-- Günlük sütun grafiği (İstanbul günü), kaynağa göre.
create or replace function izleme.site_talep_gunluk(bas timestamptz, bitis timestamptz)
returns table ("time" timestamptz, metric text, value bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('day', geldi, 'Europe/Istanbul'), kaynak, count(*)
    from izleme.site_talepleri(bas, bitis)
   group by 1, 2
   order by 1
$$;

revoke all on all functions in schema izleme from public, anon, authenticated, service_role;
grant execute on all functions in schema izleme to edoras_izleme;
