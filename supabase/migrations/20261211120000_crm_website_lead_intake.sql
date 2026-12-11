-- Website demo / offer submissions: server-to-server intake idempotency.
-- Applied only to the EdorasCRM database; does not touch the Edoras application database.
begin;

alter table public.crm_leads
  add column if not exists external_submission_id uuid;

create unique index if not exists crm_leads_external_submission_id_key
  on public.crm_leads (external_submission_id)
  where external_submission_id is not null;

comment on column public.crm_leads.external_submission_id is
  'Idempotency key from the Edoras website server intake. Null for manually created CRM leads.';

commit;
