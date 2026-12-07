-- CCS quarterly data report (Department of Education), loaded automatically by
-- /api/cron/ccs-sync. Public aggregate market evidence only (PRODUCT_BOUNDARIES.md).

create table if not exists public.ccs_releases (
  quarter_end      date primary key,
  quarter_label    text not null,
  report_url       text not null,
  xlsx_url         text not null,
  file_sha256      text not null,
  sa3_rows         integer not null,
  children_0_5_total integer,
  status           text not null check (status in ('live', 'failed')),
  error            text,
  retrieved_at     timestamptz not null default now()
);

create table if not exists public.ccs_sa3_quarterly (
  quarter_end          date not null references public.ccs_releases(quarter_end) on delete cascade,
  sa3_code             text not null,
  sa3_name             text not null,
  children_0_5         integer,
  children_6_plus      integer,
  children_total       integer,
  families             integer,
  services             integer,
  cbdc_service_count   integer,
  cbdc_mean_fee_hr     numeric(8,2),
  cbdc_fee_growth_pct  numeric(8,3),
  cbdc_pct_above_cap   numeric(8,3),
  primary key (quarter_end, sa3_code)
);

create index if not exists ccs_sa3_quarterly_sa3_idx on public.ccs_sa3_quarterly (sa3_code);

-- Latest live quarter per SA3, for the backend and the app to read.
create or replace view public.ccs_sa3_latest as
select s.*, r.quarter_label, r.report_url
from public.ccs_sa3_quarterly s
join public.ccs_releases r using (quarter_end)
where r.quarter_end = (select max(quarter_end) from public.ccs_releases where status = 'live');

alter table public.ccs_releases enable row level security;
alter table public.ccs_sa3_quarterly enable row level security;

-- Public government data: readable by anyone, writable only by the service role.
create policy "ccs_releases read" on public.ccs_releases for select using (true);
create policy "ccs_sa3_quarterly read" on public.ccs_sa3_quarterly for select using (true);
