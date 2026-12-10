-- Retenção de dados temporários da Central de Auditoria.
-- APLICACAO CONTROLADA: este arquivo é um roteiro operacional; não executar em produção
-- até concluir homologação e aprovar a janela de retenção.
--
-- Política:
--   * relatórios preparados: remover somente após expires_at e fora de processamento;
--   * logs técnicos de execução: manter 30 dias;
--   * preparações matinais: manter 90 dias;
--   * snapshots de triagem: remover após 30 dias somente se nenhum envio os referenciar;
--   * histórico de envio (dispatches): preservar a chave/status mínimos para antiduplicidade;
--   * falhas/processamentos incertos: preservar;
--   * comprovantes de leitura: preservar datas e metadados de auditoria.
--
-- Não apaga cadastros de destinatários, dados de chamados ou histórico de envios.

create or replace function public.audit_cleanup_transient_records()
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_prepared integer := 0;
  v_run_logs integer := 0;
  v_morning integer := 0;
  v_snapshots integer := 0;
  v_cron_runs integer := 0;
begin
  delete from public.audit_email_prepared_reports p
  where p.expires_at < now()
    and p.status = 'ready'
    and not exists (
      select 1
      from public.audit_email_sector_dispatches d
      where d.dispatch_key = p.dispatch_key
        and d.status = 'processing'
    );
  get diagnostics v_prepared = row_count;

  delete from public.audit_email_run_logs
  where created_at < now() - interval '30 days';
  get diagnostics v_run_logs = row_count;

  delete from public.audit_report_morning_preparations
  where prepared_at < now() - interval '90 days';
  get diagnostics v_morning = row_count;

  delete from public.audit_triage_snapshots s
  where s.created_at < now() - interval '30 days'
    and not exists (
      select 1
      from public.audit_triage_dispatches d
      where d.snapshot_id = s.id
    );
  get diagnostics v_snapshots = row_count;

  -- pg_cron não elimina automaticamente o histórico de execuções.
  -- Mantém 30 dias para diagnóstico operacional.
  delete from cron.job_run_details
  where coalesce(end_time, start_time) < now() - interval '30 days';
  get diagnostics v_cron_runs = row_count;

  return jsonb_build_object(
    'prepared_reports_deleted', v_prepared,
    'email_run_logs_deleted', v_run_logs,
    'morning_preparations_deleted', v_morning,
    'unreferenced_triage_snapshots_deleted', v_snapshots,
    'cron_run_details_deleted', v_cron_runs,
    'retention_days', jsonb_build_object(
      'email_run_logs', 30,
      'morning_preparations', 90,
      'triage_snapshots', 30,
      'cron_run_details', 30
    )
  );
end;
$$;

revoke all on function public.audit_cleanup_transient_records() from public;
revoke all on function public.audit_cleanup_transient_records() from anon;
revoke all on function public.audit_cleanup_transient_records() from authenticated;
grant execute on function public.audit_cleanup_transient_records() to postgres;

-- Executar somente depois da aprovação da homologação.
-- Supabase Cron usa cron.schedule; não editar diretamente cron.job.
select cron.schedule(
  'audit-cleanup-transient-records-daily',
  '20 6 * * *',
  $$select public.audit_cleanup_transient_records();$$
);
