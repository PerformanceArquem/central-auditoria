-- HOMOLOGAÇÃO: substitui a finalização incremental para encerrar a janela.
-- Não executar em Produção. Aplicar somente após revisão do período inicial.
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

  UPDATE public.audit_incremental_state
  SET
    window_start = CASE
      WHEN p_success AND p_count < 5 THEN window_end
      ELSE window_start
    END,
    window_end = CASE
      WHEN p_success AND p_count < 5
        THEN window_end + (window_end - window_start)
      ELSE window_end
    END,
    next_offset = CASE
      WHEN p_success AND p_count < 5 THEN 0
      WHEN p_success THEN next_offset + p_count
      ELSE next_offset
    END,
    lease_token = NULL,
    lease_until = NULL,
    last_success_at = CASE
      WHEN p_success THEN clock_timestamp()
      ELSE last_success_at
    END,
    last_error = CASE
      WHEN p_success THEN NULL
      ELSE left(p_error, 2000)
    END,
    updated_at = clock_timestamp()
  WHERE job_name = 'movidesk_incremental'
    AND lease_token = p_token
    AND lease_until > clock_timestamp();

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.audit_incremental_finish(uuid, integer, boolean, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_incremental_finish(uuid, integer, boolean, text)
TO service_role;
