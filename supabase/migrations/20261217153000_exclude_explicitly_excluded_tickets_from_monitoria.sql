-- Exclui chamados e ações removidos, preservando a validação de autoria já existente.
CREATE OR REPLACE FUNCTION public.audit_monitoria_chat_candidates_full(
 p_name text, p_from date, p_to date, p_list boolean DEFAULT false
) RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
WITH input_ok AS (
 SELECT 1
 WHERE p_name IS NOT NULL
   AND p_name=pg_catalog.btrim(p_name)
   AND pg_catalog.length(p_name) BETWEEN 1 AND 160
   AND p_from IS NOT NULL AND p_to IS NOT NULL
   AND p_to>=p_from AND p_to-p_from<=366
), appointments AS MATERIALIZED (
 SELECT a.ticket_id,max(a.appointment_date) AS appointment_date
 FROM public.audit_direct_appointments a
 JOIN public.audit_direct_tickets t ON t.ticket_id=a.ticket_id
 CROSS JOIN input_ok
 WHERE a.sector='Suporte'
   AND a.collaborator_name=p_name
   AND a.appointment_date BETWEEN p_from AND p_to
   AND a.ticket_id ~ '^[0-9]{1,12}$'
   AND coalesce(t.payload->'isDeleted','false'::jsonb) <> 'true'::jsonb
   AND NOT EXISTS (
     SELECT 1 FROM public.audit_reporting_excluded_ticket_ids x
     WHERE x.ticket_id=a.ticket_id
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.audit_monitoria_reviews r
     WHERE r.channel='chat' AND r.source_id=a.ticket_id
       AND r.collaborator_name=p_name
   )
 GROUP BY a.ticket_id
), eligible AS MATERIALIZED (
 SELECT a.ticket_id,a.appointment_date,counts.interactions
 FROM appointments a
 JOIN public.audit_direct_tickets t ON t.ticket_id=a.ticket_id
 CROSS JOIN LATERAL (
   SELECT count(*) AS interactions
   FROM pg_catalog.jsonb_array_elements(
     CASE WHEN pg_catalog.jsonb_typeof(t.payload->'actions')='array'
       THEN t.payload->'actions' ELSE '[]'::jsonb END
   ) action
   WHERE pg_catalog.jsonb_typeof(action)='object'
     AND coalesce(action->'isDeleted','false'::jsonb)
       IN ('false'::jsonb,'null'::jsonb,'0'::jsonb,'""'::jsonb)
     AND pg_catalog.btrim(coalesce(
       nullif(action->>'description',''),action->>'htmlDescription',''
     ))<>''
 ) counts
 WHERE counts.interactions>=2
   AND EXISTS (
     SELECT 1 FROM public.audit_support_chat_times c
     WHERE c.ticket_id=a.ticket_id
       AND pg_catalog.btrim(c.owner_name)=p_name
   )
   AND NOT EXISTS (
     SELECT 1 FROM public.audit_support_chat_times c
     WHERE c.ticket_id=a.ticket_id
       AND pg_catalog.btrim(c.owner_name) IS DISTINCT FROM p_name
   )
)
SELECT pg_catalog.jsonb_build_object(
 'valid',exists(SELECT 1 FROM input_ok),
 'candidateCount',(SELECT count(*) FROM appointments),
 'eligibleCount',(SELECT count(*) FROM eligible),
 'sample',(SELECT pg_catalog.jsonb_build_object(
   'ticketId',e.ticket_id,'date',e.appointment_date,'interactions',e.interactions
 ) FROM eligible e ORDER BY pg_catalog.random() LIMIT 1),
 'list',CASE WHEN p_list THEN coalesce((
   SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'ticketId',e.ticket_id,'date',e.appointment_date,'interactions',e.interactions
   ) ORDER BY e.appointment_date DESC,e.ticket_id)
   FROM (SELECT * FROM eligible ORDER BY appointment_date DESC,ticket_id LIMIT 5000) e
 ),'[]'::jsonb) ELSE '[]'::jsonb END
);
$function$;
REVOKE ALL ON FUNCTION public.audit_monitoria_chat_candidates_full(text,date,date,boolean)
 FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.audit_monitoria_chat_candidates_full(text,date,date,boolean)
 TO service_role;
