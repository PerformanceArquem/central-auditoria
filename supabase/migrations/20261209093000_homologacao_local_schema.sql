-- Homologacao local: estrutura minima observada no schema public de Producao.
-- Sem dados, segredos, cron, triggers de integracao ou configuracao remota.
-- Aplicar somente no Supabase local.

create table public.audit_direct_appointments (
  appointment_key text primary key,
  ticket_id text not null,
  collaborator_name text,
  sector text,
  activity text,
  appointment_date date,
  duration_minutes integer,
  source_synced_at timestamptz
);

create index idx_audit_direct_appointments_date
  on public.audit_direct_appointments (appointment_date);
create index idx_audit_direct_appointments_sector_date
  on public.audit_direct_appointments (sector, appointment_date);
create index idx_audit_direct_appointments_ticket
  on public.audit_direct_appointments (ticket_id);

create table public.audit_direct_tickets (
  ticket_id text primary key,
  payload jsonb,
  created_at_source timestamptz,
  last_update_source timestamptz,
  closed_at_source timestamptz,
  source_synced_at timestamptz
);

create table public.audit_incremental_state (
  job_name text primary key,
  window_start timestamptz not null,
  window_end timestamptz not null,
  next_offset integer not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  last_success_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  constraint audit_incremental_state_check check (window_end > window_start),
  constraint audit_incremental_state_next_offset_check check (next_offset >= 0)
);

create table public.audit_recent_reconcile_state (
  id integer primary key,
  period_start date not null,
  period_end date not null,
  next_offset integer not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  is_completed boolean not null default false,
  last_success_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now(),
  constraint audit_recent_reconcile_state_check check (period_end > period_start),
  constraint audit_recent_reconcile_state_id_check check (id = 1),
  constraint audit_recent_reconcile_state_next_offset_check check (next_offset >= 0)
);

create table public.audit_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.tm_state (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.tm_tickets (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Mantem o comportamento de seguranca observado: RLS habilitado e sem policies.
alter table public.audit_direct_appointments enable row level security;
alter table public.audit_direct_tickets enable row level security;
alter table public.audit_incremental_state enable row level security;
alter table public.audit_recent_reconcile_state enable row level security;
alter table public.audit_users enable row level security;
alter table public.tm_state enable row level security;
alter table public.tm_tickets enable row level security;

-- As rotinas abaixo sao reproduzidas para testes locais. Nao criam agendamentos.
create or replace function public.audit_incremental_claim()
returns table(claimed_token uuid, claimed_from timestamptz, claimed_to timestamptz, claimed_offset integer)
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_token uuid;
begin
  update public.audit_incremental_state s
  set lease_token = gen_random_uuid(),
      lease_until = clock_timestamp() + interval '10 minutes',
      updated_at = clock_timestamp()
  where s.job_name = 'movidesk_incremental'
    and (s.lease_until is null or s.lease_until < clock_timestamp())
  returning s.lease_token, s.window_start, s.window_end, s.next_offset
  into v_token, claimed_from, claimed_to, claimed_offset;

  if not found then return; end if;
  claimed_token := v_token;
  return next;
end;
$function$;

create or replace function public.audit_incremental_finish(
  p_token uuid, p_count integer, p_success boolean, p_error text
)
returns boolean
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_rows integer;
begin
  if p_token is null or p_count is null or p_count < 0 or p_count > 5 or p_success is null then
    return false;
  end if;
  if p_success and p_error is not null then return false; end if;
  if not p_success and (p_count <> 0 or p_error is null) then return false; end if;

  update public.audit_incremental_state
  set next_offset = case when p_success then next_offset + p_count else next_offset end,
      lease_token = null,
      lease_until = null,
      last_success_at = case when p_success then clock_timestamp() else last_success_at end,
      last_error = case when p_success then null else left(p_error, 2000) end,
      updated_at = clock_timestamp()
  where job_name = 'movidesk_incremental'
    and lease_token = p_token
    and lease_until > clock_timestamp();

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$function$;

create or replace function public.audit_recent_claim()
returns table(
  claimed_token uuid, claimed_start date, claimed_end date,
  claimed_offset integer, already_completed boolean
)
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_token uuid;
begin
  update public.audit_recent_reconcile_state s
  set lease_token = gen_random_uuid(),
      lease_until = clock_timestamp() + interval '10 minutes',
      updated_at = clock_timestamp()
  where s.id = 1
    and not s.is_completed
    and (s.lease_until is null or s.lease_until < clock_timestamp())
  returning s.lease_token, s.period_start, s.period_end, s.next_offset, s.is_completed
  into v_token, claimed_start, claimed_end, claimed_offset, already_completed;

  if not found then return; end if;
  claimed_token := v_token;
  return next;
end;
$function$;

create or replace function public.audit_recent_finish(
  p_token uuid, p_count integer, p_complete boolean, p_error text
)
returns boolean
language plpgsql
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_rows integer;
begin
  if p_token is null or p_count is null or p_count < 0 or p_count > 10 or p_complete is null then
    return false;
  end if;

  if p_error is null then
    if p_complete <> (p_count < 10) then return false; end if;
  else
    if p_count <> 0 or p_complete then return false; end if;
  end if;

  update public.audit_recent_reconcile_state
  set next_offset = case when p_error is null then next_offset + p_count else next_offset end,
      is_completed = case when p_error is null then p_complete else is_completed end,
      lease_token = null,
      lease_until = null,
      last_success_at = case when p_error is null then clock_timestamp() else last_success_at end,
      last_error = case when p_error is null then null else left(p_error, 2000) end,
      updated_at = clock_timestamp()
  where id = 1
    and lease_token = p_token
    and lease_until > clock_timestamp();

  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$function$;

grant all on public.audit_direct_appointments to service_role;
grant all on public.audit_direct_tickets to service_role;
grant all on public.audit_incremental_state to service_role;
grant all on public.audit_recent_reconcile_state to service_role;
grant all on public.audit_users to service_role;
grant all on public.tm_state to service_role;
grant all on public.tm_tickets to service_role;
