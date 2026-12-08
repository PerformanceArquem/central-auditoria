-- HOMOLOGAÇÃO: proposta de correção para o controle central de pausa.
-- NÃO EXECUTAR DURANTE ESTA HOMOLOGAÇÃO.
-- A aplicação futura exige autorização expressa e revisão prévia da função instalada.
-- O cron 16 já existe; este script não cria nem agenda um novo job.
-- Mantém o estado global paused atual: se estiver pausado, desativa o job 16.
begin;

do $register$
declare
  current_paused boolean;
  installed_name text;
begin
  select paused into strict current_paused
  from public.audit_email_delivery_control
  where id=true
  for update;

  select jobname into strict installed_name
  from cron.job
  where jobid=16;

  if installed_name<>'audit-alert-email-six-sectors' then
    raise exception 'O job 16 não corresponde ao cron de alertas esperado';
  end if;

  insert into public.audit_email_delivery_jobs(job_id,job_name,enabled_on_resume)
  values(16,'audit-alert-email-six-sectors',true)
  on conflict(job_id) do update
    set job_name=excluded.job_name,
        enabled_on_resume=excluded.enabled_on_resume;

  -- Sincroniza o job órfão com a pausa global atual sem alterar a chave global.
  perform cron.alter_job(job_id:=16,active:=not current_paused);
end;
$register$;

create or replace function audit_mail_internal.set_delivery_paused(
  p_paused boolean,
  p_expected_revision bigint,
  p_actor uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  current_state public.audit_email_delivery_control%rowtype;
  j record;
begin
  if p_paused is null or p_actor is null or not exists(
    select 1 from public.audit_users
    where user_id=p_actor and role='admin' and is_active=true
  ) then
    raise exception 'Administrador inválido';
  end if;

  select * into strict current_state
  from public.audit_email_delivery_control
  where id=true
  for update;

  if current_state.revision<>p_expected_revision then
    raise exception 'A chave foi alterada por outro administrador. Atualize a página.';
  end if;

  for j in
    select saved.*
    from public.audit_email_delivery_jobs saved
    join cron.job actual
      on actual.jobid=saved.job_id
     and actual.jobname=saved.job_name
    where saved.job_id in (4,9,11,12,13,14,16)
  loop
    perform cron.alter_job(
      job_id:=j.job_id,
      active:=(not p_paused and j.enabled_on_resume)
    );
  end loop;

  update public.audit_email_delivery_control
  set paused=p_paused,
      revision=revision+1,
      changed_at=now(),
      changed_by=p_actor
  where id=true
  returning * into current_state;

  insert into public.audit_email_run_logs(action,batch_group,http_status,ok,summary)
  values(
    'email_delivery_control',
    'admin',
    200,
    true,
    jsonb_build_object(
      'paused',p_paused,
      'revision',current_state.revision,
      'changedBy',p_actor
    )
  );

  return jsonb_build_object(
    'paused',current_state.paused,
    'revision',current_state.revision,
    'changed_at',current_state.changed_at
  );
end;
$function$;

commit;
