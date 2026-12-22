CREATE OR REPLACE FUNCTION public.audit_monitoria_chat_candidates_full(
  p_name text,
  p_from date,
  p_to date,
  p_list boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
WITH input_ok AS (
  SELECT 1
  WHERE p_name IS NOT NULL
    AND p_name = pg_catalog.btrim(p_name)
    AND pg_catalog.length(p_name) BETWEEN 1 AND 160
    AND p_from IS NOT NULL
    AND p_to IS NOT NULL
    AND p_to >= p_from
    AND p_to - p_from <= 366
),
appointments AS MATERIALIZED (
  SELECT
    a.ticket_id,
    max(a.appointment_date) AS appointment_date,
    t.payload
  FROM public.audit_direct_appointments AS a
  JOIN public.audit_direct_tickets AS t
    ON t.ticket_id = a.ticket_id
  CROSS JOIN input_ok
  WHERE a.sector = 'Suporte'
    AND a.collaborator_name = p_name
    AND a.appointment_date BETWEEN p_from AND p_to
    AND a.ticket_id ~ '^[0-9]{1,12}$'
    AND pg_catalog.coalesce(t.payload->'isDeleted', 'false'::jsonb) <> 'true'::jsonb
    -- Inline the exact exclusions from audit_reporting_excluded_ticket_ids.
    -- This avoids re-expanding that view for each appointment row.
    AND pg_catalog.upper(pg_catalog.btrim(t.payload->>'subject'))
      IS DISTINCT FROM 'TM-HOMOLOG-001'
    AND NOT EXISTS (
      SELECT 1
      FROM public.audit_homologation_ticket_ids AS x
      WHERE x.ticket_id = a.ticket_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.audit_monitoria_reviews AS r
      WHERE r.channel = 'chat'
        AND r.source_id = a.ticket_id
        AND r.collaborator_name = p_name
    )
  GROUP BY a.ticket_id, t.payload
),
eligible AS MATERIALIZED (
  SELECT
    a.ticket_id,
    a.appointment_date,
    counts.interactions
  FROM appointments AS a
  CROSS JOIN LATERAL (
    SELECT count(*) AS interactions
    FROM pg_catalog.jsonb_array_elements(
      CASE
        WHEN pg_catalog.jsonb_typeof(a.payload->'actions') = 'array'
          THEN a.payload->'actions'
        ELSE '[]'::jsonb
      END
    ) AS action
    WHERE pg_catalog.jsonb_typeof(action) = 'object'
      AND pg_catalog.coalesce(action->'isDeleted', 'false'::jsonb)
        IN ('false'::jsonb, 'null'::jsonb, '0'::jsonb, '""'::jsonb)
      AND pg_catalog.btrim(pg_catalog.coalesce(
        pg_catalog.nullif(action->>'description', ''),
        action->>'htmlDescription',
        ''
      )) <> ''
  ) AS counts
  WHERE counts.interactions >= 2
    -- audit_support_chat_times is a view over audit_direct_tickets and
    -- yields exactly one row per ticket. Read its owner directly from the
    -- payload already fetched above instead of repeatedly scanning that view.
    AND pg_catalog.nullif(
      pg_catalog.btrim((a.payload->'owner')->>'businessName'),
      ''
    ) = p_name
)
SELECT pg_catalog.jsonb_build_object(
  'valid', EXISTS (SELECT 1 FROM input_ok),
  'candidateCount', (SELECT count(*) FROM appointments),
  'eligibleCount', (SELECT count(*) FROM eligible),
  'sample', (
    SELECT pg_catalog.jsonb_build_object(
      'ticketId', e.ticket_id,
      'date', e.appointment_date,
      'interactions', e.interactions
    )
    FROM eligible AS e
    ORDER BY pg_catalog.random()
    LIMIT 1
  ),
  'list',
  CASE
    WHEN p_list THEN coalesce((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'ticketId', e.ticket_id,
          'date', e.appointment_date,
          'interactions', e.interactions
        )
        ORDER BY e.appointment_date DESC, e.ticket_id
      )
      FROM (
        SELECT *
        FROM eligible
        ORDER BY appointment_date DESC, ticket_id
        LIMIT 5000
      ) AS e
    ), '[]'::jsonb)
    ELSE '[]'::jsonb
  END
);
$function$;

REVOKE ALL ON FUNCTION public.audit_monitoria_chat_candidates_full(text, date, date, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audit_monitoria_chat_candidates_full(text, date, date, boolean)
  TO service_role;
