-- Zamanlanmış rapora "Bireysel özet" bölümü (individualDaily): sections kısıtı yedinci değeri kabul eder.
-- Var olan satırlar geçerli kalır (yalnız genişler). Geri alma: 20260929230000_crm_reports.sql'deki altı değerli kısıt
-- (önce bu bölümü kullanan abonelikleri düzelt).
alter table public.crm_report_subscriptions drop constraint crm_report_subscriptions_sections_check;
alter table public.crm_report_subscriptions add constraint crm_report_subscriptions_sections_check
  check (
    cardinality(sections) between 1 and 7
    and array_position(sections, null) is null
    and sections <@ array['todayTasks', 'endingDemos', 'expiring60', 'openOffers', 'newSignups', 'salesTotal', 'individualDaily']::text[]
  );
