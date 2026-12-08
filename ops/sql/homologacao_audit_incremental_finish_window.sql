-- HOMOLOGAÇÃO: finalização incremental com avanço controlado da janela.
-- Aplicar somente no Supabase de homologação.
-- Preserva a duração configurada na primeira janela e nunca avança para o futuro.

ALTER TABLE public.audit_incremental_state
  ADD COLUMN IF NOT EXISTS window_seconds integer;

UPDATE public.audit_incremental_state
SET window_seconds = GREATEST(
  1,
  CEIL(EXTRACT(EPOCH FROM (window_end - window_start)))::integer
)
WHERE window_seconds IS NULL
  AND window_end > window_start;

DO $constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.audit_incremental_state'::regclass
      AND conname = 'audit_incremental_state_window_seconds_check'
  ) THEN
    ALTER TABLE public.audit_incremental_state
      ADD CONSTRAINT audit_incremental_state_window_seconds_check
      CHECK (window_seconds IS NULL OR window_seconds > 0);
  END IF;
END;
$constraint$;

CREATE OR REPLACE FUNCTION public.audit_incremental_finish(
  p_token uuid,
  p_count integer,
  p_success boolean,
  p_error text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_rows integer;
  v_now timestamptz := clock_timestamp();
  v_window_seconds integer;
BEGIN
  IF p_token IS NULL
     OR p_count IS NULL
     OR p_count < 0
     OR p_count > 5
     OR p_success IS NULL THEN
    RETURN false;
  END IF;

  IF p_success AND p_error IS NOT NULL THEN
    RETURN false;
  END IF;

  IF NOT p_success AND (p_count <> 0 OR p_error IS NULL) THEN
    RETURN false;
  END IF;

  UPDATE public.audit_incremental_state AS s
  SET
    window_seconds = CASE
      WHEN p_success THEN COALESCE(
        s.window_seconds,
        GREATEST(
          1,
          CEIL(EXTRACT(EPOCH FROM (s.window_end - s.window_start)))::integer
        )
      )
      ELSE s.window_seconds
    END,
    window_start = CASE
      WHEN p_success
       AND p_count < 5
       AND s.window_end < v_now
        THEN s.window_end
      ELSE s.window_start
    END,
    window_end = CASE
      WHEN p_success
       AND p_count < 5
       AND s.window_end < v_now
        THEN LEAST(
          s.window_end + make_interval(secs => COALESCE(
            s.window_seconds,
            GREATEST(
              1,
              CEIL(EXTRACT(EPOCH FROM (s.window_end - s.window_start)))::integer
            )
          )),
          v_now
        )
      ELSE s.window_end
    END,
    next_offset = CASE
      WHEN p_success AND p_count < 5 THEN 0
      WHEN p_success THEN s.next_offset + p_count
      ELSE s.next_offset
    END,
    lease_token = NULL,
    lease_until = NULL,
    last_success_at = CASE
      WHEN p_success THEN v_now
      ELSE s.last_success_at
    END,
    last_error = CASE
      WHEN p_success THEN NULL
      ELSE left(p_error, 2000)
    END,
    updated_at = v_now
  WHERE s.job_name = 'movidesk_incremental'
    AND s.lease_token = p_token
    AND s.lease_until > v_now;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_incremental_finish(uuid, integer, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_incremental_finish(uuid, integer, boolean, text)
  TO service_role;
