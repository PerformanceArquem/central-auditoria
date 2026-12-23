-- Read-only preflight for alert-center-email-dispatch.
-- Safe to run in production: SELECT only; creates/updates nothing and sends no email.
with required_relations(name) as (
  values
    ('public.audit_users'),
    ('public.audit_alert_email_settings'),
    ('public.audit_email_recipients'),
    ('public.audit_email_holidays'),
    ('public.audit_recent_reconcile_state'),
    ('public.audit_direct_tickets'),
    ('public.audit_direct_appointments'),
    ('public.audit_triage_lookup_review'),
    ('public.audit_alert_email_history'),
    ('public.audit_homologation_ticket_ids'),
    ('public.audit_email_delivery_control')
),
relation_check as (
  select name, to_regclass(name) is not null as exists
  from required_relations
),
required_columns(table_name, column_name) as (
  values
    ('public.audit_recent_reconcile_state','is_completed'),
    ('public.audit_recent_reconcile_state','period_start'),
    ('public.audit_recent_reconcile_state','period_end'),
    ('public.audit_recent_reconcile_state','last_success_at'),
    ('public.audit_recent_reconcile_state','last_error'),
    ('public.audit_direct_tickets','ticket_id'),
    ('public.audit_direct_tickets','payload'),
    ('public.audit_direct_tickets','source_synced_at'),
    ('public.audit_direct_tickets','closed_at_source'),
    ('public.audit_direct_appointments','ticket_id'),
    ('public.audit_direct_appointments','appointment_date'),
    ('public.audit_direct_appointments','duration_minutes'),
    ('public.audit_direct_appointments','is_valid'),
    ('public.audit_email_recipients','id'),
    ('public.audit_email_recipients','active'),
    ('public.audit_email_recipients','daily_enabled'),
    ('public.audit_email_recipients','email')
),
column_check as (
  select c.table_name,c.column_name,
    exists (
      select 1 from information_schema.columns i
      where (i.table_schema||'.'||i.table_name)=c.table_name
        and i.column_name=c.column_name
    ) as exists
  from required_columns c
),
function_check as (
  select to_regprocedure('public.audit_alert_email_snapshot()') is not null as snapshot_function_exists
)
select 'relation' as check_type, name as object_name,
       case when exists then 'OK' else 'MISSING' end as status
from relation_check
union all
select 'column',table_name||'.'||column_name,
       case when exists then 'OK' else 'MISSING' end
from column_check
union all
select 'function','public.audit_alert_email_snapshot()',
       case when snapshot_function_exists then 'OK' else 'MISSING' end
from function_check
order by 1,2;
