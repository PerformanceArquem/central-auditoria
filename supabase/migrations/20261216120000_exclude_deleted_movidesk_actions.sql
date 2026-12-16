-- Soft invalidation only: preserve the audit trail and never infer deletion from absence.
alter table public.audit_direct_appointments
  add column if not exists is_valid boolean not null default true,
  add column if not exists source_action_id text,
  add column if not exists invalidated_at timestamptz,
  add column if not exists invalidation_reason text;

create index if not exists audit_direct_appointments_valid_date_idx
  on public.audit_direct_appointments (appointment_date, sector)
  where is_valid = true;

create index if not exists audit_direct_appointments_ticket_action_idx
  on public.audit_direct_appointments (ticket_id, source_action_id);

comment on column public.audit_direct_appointments.is_valid is
  'False only when Movidesk explicitly reports the source action as deleted; rows are retained for audit.';
comment on column public.audit_direct_appointments.source_action_id is
  'Movidesk action ID used to reconcile and invalidate its time appointments.';
comment on column public.audit_direct_appointments.invalidation_reason is
  'Evidence-based reason for soft invalidation; absence from an API response is not evidence.';
