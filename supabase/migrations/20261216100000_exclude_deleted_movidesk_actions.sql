-- Mantém histórico de apontamentos, mas permite invalidar somente os vinculados a ações excluídas.
ALTER TABLE public.audit_direct_appointments
  ADD COLUMN IF NOT EXISTS is_valid boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS invalidated_at timestamptz,
  ADD COLUMN IF NOT EXISTS invalidation_reason text,
  ADD COLUMN IF NOT EXISTS source_action_id text;

CREATE INDEX IF NOT EXISTS idx_audit_direct_appointments_valid_date
  ON public.audit_direct_appointments (is_valid, appointment_date);
