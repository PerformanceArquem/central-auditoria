-- Isolated HML read access for Monitoria collaborator and candidate queries.
-- No service-role credential is exposed to the browser or Worker route.

begin;

create table if not exists public.audit_reporting_excluded_ticket_ids (
  ticket_id text
);
alter table public.audit_reporting_excluded_ticket_ids enable row level security;
revoke all on public.audit_reporting_excluded_ticket_ids from public, anon, authenticated;

create or replace function public.is_active_quality_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.audit_users u
    where u.user_id = auth.uid()
      and u.is_active is true
      and lower(u.role) = 'admin'
  );
$$;
revoke all on function public.is_active_quality_admin() from public, anon;
grant execute on function public.is_active_quality_admin() to authenticated;

drop policy if exists hml_quality_admin_read_self on public.audit_users;
create policy hml_quality_admin_read_self
on public.audit_users for select to authenticated
using (user_id = auth.uid());

grant select on public.audit_users to authenticated;

drop policy if exists hml_quality_admin_read_appointments on public.audit_direct_appointments;
create policy hml_quality_admin_read_appointments
on public.audit_direct_appointments for select to authenticated
using (public.is_active_quality_admin());

grant select on public.audit_direct_appointments to authenticated;

grant select on public.audit_direct_tickets,
  public.audit_monitoria_reviews,
  public.audit_reporting_excluded_ticket_ids to authenticated;

drop policy if exists hml_quality_admin_read_tickets on public.audit_direct_tickets;
create policy hml_quality_admin_read_tickets
on public.audit_direct_tickets for select to authenticated
using (public.is_active_quality_admin());

drop policy if exists hml_quality_admin_read_reviews on public.audit_monitoria_reviews;
create policy hml_quality_admin_read_reviews
on public.audit_monitoria_reviews for select to authenticated
using (public.is_active_quality_admin());

drop policy if exists hml_quality_admin_read_exclusions on public.audit_reporting_excluded_ticket_ids;
create policy hml_quality_admin_read_exclusions
on public.audit_reporting_excluded_ticket_ids for select to authenticated
using (public.is_active_quality_admin());


create or replace function public.audit_monitoria_chat_candidates_full(
  p_name text,
  p_from date,
  p_to date,
  p_list boolean default false
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
with authorized as (
  select 1 where public.is_active_quality_admin()
),
input_ok as (
  select 1
  where p_name is not null
    and p_name = pg_catalog.btrim(p_name)
    and pg_catalog.length(p_name) between 1 and 160
    and p_from is not null
    and p_to is not null
    and p_to >= p_from
    and p_to - p_from <= 366
    and exists (select 1 from authorized)
),
appointments as materialized (
  select a.ticket_id, max(a.appointment_date) as appointment_date
  from public.audit_direct_appointments a
  join public.audit_direct_tickets t on t.ticket_id = a.ticket_id
  cross join input_ok
  where a.is_valid is true
    and a.sector = 'Suporte'
    and a.collaborator_name = p_name
    and a.appointment_date between p_from and p_to
    and a.ticket_id ~ '^[0-9]{1,12}$'
    and coalesce(t.payload->'isDeleted', 'false'::jsonb) <> 'true'::jsonb
    and not exists (
      select 1 from public.audit_reporting_excluded_ticket_ids x
      where x.ticket_id = a.ticket_id
    )
    and not exists (
      select 1 from public.audit_monitoria_reviews r
      where r.channel = 'chat'
        and r.source_id = a.ticket_id
        and r.collaborator_name = p_name
    )
  group by a.ticket_id
),
eligible as materialized (
  select a.ticket_id, a.appointment_date, counts.interactions
  from appointments a
  join public.audit_direct_tickets t on t.ticket_id = a.ticket_id
  cross join lateral (
    select count(*) as interactions
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(t.payload->'actions') = 'array'
        then t.payload->'actions' else '[]'::jsonb end
    ) action
    where pg_catalog.jsonb_typeof(action) = 'object'
      and coalesce(action->'isDeleted', 'false'::jsonb) <> 'true'::jsonb
      and pg_catalog.btrim(coalesce(
        nullif(action->>'description', ''),
        action->>'htmlDescription',
        ''
      )) <> ''
  ) counts
  where counts.interactions >= 2
    and coalesce(t.payload->'isDeleted', 'false'::jsonb) <> 'true'::jsonb
)
select pg_catalog.jsonb_build_object(
  'valid', exists(select 1 from input_ok),
  'candidateCount', (select count(*) from appointments),
  'eligibleCount', (select count(*) from eligible),
  'sample', (
    select pg_catalog.jsonb_build_object(
      'ticketId', e.ticket_id,
      'date', e.appointment_date,
      'interactions', e.interactions
    )
    from eligible e
    order by pg_catalog.random()
    limit 1
  ),
  'list', case when p_list then coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'ticketId', e.ticket_id,
      'date', e.appointment_date,
      'interactions', e.interactions
    ) order by e.appointment_date desc, e.ticket_id)
    from (
      select * from eligible
      order by appointment_date desc, ticket_id
      limit 5000
    ) e
  ), '[]'::jsonb) else '[]'::jsonb end
);
$function$;

revoke all on function public.audit_monitoria_chat_candidates_full(text,date,date,boolean)
from public, anon, authenticated;
grant execute on function public.audit_monitoria_chat_candidates_full(text,date,date,boolean)
to authenticated;

commit;
