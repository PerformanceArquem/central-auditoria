-- Isolated PostgreSQL integration test for the email retention migration.
-- Runs only in GitHub Actions against a disposable PostgreSQL 17 service.
\set ON_ERROR_STOP on

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END
$roles$;

CREATE SCHEMA cron;
CREATE TABLE cron.job (
  jobid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  schedule text NOT NULL,
  command text NOT NULL,
  jobname text UNIQUE
);
CREATE TABLE cron.job_run_details (
  runid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  start_time timestamptz,
  end_time timestamptz
);
CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE new_id bigint;
BEGIN
  INSERT INTO cron.job(jobname, schedule, command)
  VALUES ($1, $2, $3)
  RETURNING jobid INTO new_id;
  RETURN new_id;
END
$$;

CREATE TABLE public.audit_email_sector_dispatches (
  dispatch_key text PRIMARY KEY,
  status text NOT NULL
);
CREATE TABLE public.audit_email_prepared_reports (
  dispatch_key text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  status text NOT NULL
);
CREATE TABLE public.audit_email_run_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.audit_report_morning_preparations (
  preparation_date date NOT NULL,
  report_kind text NOT NULL,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (preparation_date, report_kind)
);
CREATE TABLE public.audit_triage_snapshots (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.audit_triage_dispatches (
  dispatch_key text PRIMARY KEY,
  snapshot_id uuid NOT NULL
);
CREATE TABLE public.audit_email_read_receipts (
  dispatch_key text PRIMARY KEY,
  first_opened_at timestamptz
);

INSERT INTO public.audit_email_prepared_reports VALUES
  ('delete-expired-ready', now() - interval '1 day', 'ready'),
  ('keep-processing', now() - interval '1 day', 'ready'),
  ('keep-future', now() + interval '1 day', 'ready'),
  ('keep-expired-status', now() - interval '1 day', 'expired');

INSERT INTO public.audit_email_sector_dispatches VALUES
  ('keep-processing', 'processing'),
  ('keep-sent-history', 'sent'),
  ('keep-failed-history', 'failed');

INSERT INTO public.audit_email_run_logs(created_at) VALUES
  (now() - interval '31 days'), (now() - interval '2 days');

INSERT INTO public.audit_report_morning_preparations(preparation_date, report_kind, prepared_at) VALUES
  (current_date - 100, 'daily', now() - interval '100 days'),
  (current_date - 2, 'daily', now() - interval '2 days');

INSERT INTO public.audit_triage_snapshots(id, created_at) VALUES
  ('00000000-0000-0000-0000-000000000001', now() - interval '31 days'),
  ('00000000-0000-0000-0000-000000000002', now() - interval '31 days'),
  ('00000000-0000-0000-0000-000000000003', now() - interval '2 days');

INSERT INTO public.audit_triage_dispatches VALUES
  ('keep-referenced-snapshot', '00000000-0000-0000-0000-000000000002');

INSERT INTO cron.job_run_details(start_time, end_time) VALUES
  (now() - interval '31 days', now() - interval '31 days'),
  (now() - interval '2 days', now() - interval '2 days');

INSERT INTO public.audit_email_read_receipts VALUES
  ('keep-read-receipt', now() - interval '60 days');

-- Apply the exact migration under test.
\ir ../supabase/migrations/20261210090000_email_retention_cleanup.sql

CREATE TEMP TABLE cleanup_result AS
SELECT public.audit_cleanup_transient_records() AS result;

DO $assertions$
DECLARE r jsonb;
BEGIN
  SELECT result INTO r FROM cleanup_result;
  IF (r->>'prepared_reports_deleted')::int <> 1 THEN RAISE EXCEPTION 'Expected one expired prepared report deleted: %', r; END IF;
  IF (r->>'email_run_logs_deleted')::int <> 1 THEN RAISE EXCEPTION 'Expected one old email log deleted: %', r; END IF;
  IF (r->>'morning_preparations_deleted')::int <> 1 THEN RAISE EXCEPTION 'Expected one old morning preparation deleted: %', r; END IF;
  IF (r->>'unreferenced_triage_snapshots_deleted')::int <> 1 THEN RAISE EXCEPTION 'Expected one unreferenced old snapshot deleted: %', r; END IF;
  IF (r->>'cron_run_details_deleted')::int <> 1 THEN RAISE EXCEPTION 'Expected one old cron run deleted: %', r; END IF;

  IF EXISTS (SELECT 1 FROM public.audit_email_prepared_reports WHERE dispatch_key = 'delete-expired-ready') THEN RAISE EXCEPTION 'Expired ready report was not deleted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.audit_email_prepared_reports WHERE dispatch_key IN ('keep-processing','keep-future','keep-expired-status') GROUP BY dispatch_key HAVING count(*) = 3) THEN RAISE EXCEPTION 'Protected prepared reports were not preserved'; END IF;
  IF (SELECT count(*) FROM public.audit_email_sector_dispatches) <> 3 THEN RAISE EXCEPTION 'Dispatch history was modified'; END IF;
  IF (SELECT count(*) FROM public.audit_email_read_receipts) <> 1 THEN RAISE EXCEPTION 'Read receipt was modified'; END IF;
  IF EXISTS (SELECT 1 FROM public.audit_triage_snapshots WHERE id = '00000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Unreferenced old snapshot was not deleted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.audit_triage_snapshots WHERE id = '00000000-0000-0000-0000-000000000002') THEN RAISE EXCEPTION 'Referenced snapshot was deleted'; END IF;
  IF NOT has_function_privilege('postgres', 'public.audit_cleanup_transient_records()', 'EXECUTE') THEN RAISE EXCEPTION 'postgres cannot execute cleanup function'; END IF;
  IF has_function_privilege('anon', 'public.audit_cleanup_transient_records()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.audit_cleanup_transient_records()', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.audit_cleanup_transient_records()', 'EXECUTE') THEN
    RAISE EXCEPTION 'An application role can execute the cleanup function';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = 'public.audit_cleanup_transient_records()'::regprocedure
      AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
  ) THEN RAISE EXCEPTION 'PUBLIC retains execute privilege'; END IF;
  IF (SELECT count(*) FROM cron.job WHERE jobname = 'audit-cleanup-transient-records-daily') <> 1 THEN RAISE EXCEPTION 'Daily cleanup job missing or duplicated'; END IF;
END
$assertions$;

-- Reapply to prove the scheduler guard prevents duplicate jobs.
\ir ../supabase/migrations/20261210090000_email_retention_cleanup.sql

DO $idempotency$
BEGIN
  IF (SELECT count(*) FROM cron.job WHERE jobname = 'audit-cleanup-transient-records-daily') <> 1 THEN
    RAISE EXCEPTION 'Reapplying migration duplicated the daily job';
  END IF;
END
$idempotency$;

SELECT 'email retention migration integration: PASS' AS result;
