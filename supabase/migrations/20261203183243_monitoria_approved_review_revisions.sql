-- Additive revision history, restricted to server-side Quality operations.
begin;
create table public.audit_monitoria_review_revisions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null,
  actor_id uuid not null,
  revised_at timestamptz not null default clock_timestamp(),
  reason text not null check (length(btrim(reason)) between 1 and 1800),
  previous_review jsonb not null,
  revised_review jsonb not null
);
create index audit_monitoria_revision_review_idx on public.audit_monitoria_review_revisions(review_id,revised_at desc);
alter table public.audit_monitoria_review_revisions enable row level security;
revoke all on public.audit_monitoria_review_revisions from public,anon,authenticated,service_role;
grant select,insert on public.audit_monitoria_review_revisions to service_role;
-- No cascade/FK to the active review: preserve audit history after archival/exclusion.
create function public.audit_monitoria_revise_approved(
  p_review_id uuid, p_actor_id uuid, p_expected_approved_at timestamptz,
  p_reason text, p_criteria jsonb, p_score_suggested numeric, p_score_approved numeric, p_notes text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  old_row public.audit_monitoria_reviews%rowtype;
  new_row public.audit_monitoria_reviews%rowtype;
begin
  if not exists(select 1 from public.audit_users where user_id=p_actor_id and is_active=true and lower(role::text)='admin') then
    return jsonb_build_object('ok',false,'code','forbidden');
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 1800
      or p_criteria is null or jsonb_typeof(p_criteria)<>'array'
      or p_score_suggested is null or p_score_suggested not between 0 and 100
      or p_score_approved is null or p_score_approved not between 0 and 100 then
    return jsonb_build_object('ok',false,'code','invalid');
  end if;
  select * into old_row from public.audit_monitoria_reviews where id=p_review_id for update;
  if not found or old_row.review_status<>'approved' or old_row.approved_at is distinct from p_expected_approved_at then
    return jsonb_build_object('ok',false,'code','conflict');
  end if;
  if old_row.critical_confirmed is true and p_score_approved<>0 then
    return jsonb_build_object('ok',false,'code','invalid');
  end if;
  update public.audit_monitoria_reviews
    set criteria=p_criteria, score_suggested=p_score_suggested, score_approved=p_score_approved,
        reviewer_notes=p_notes, approved_by=p_actor_id, approved_at=clock_timestamp()
    where id=p_review_id returning * into new_row;
  insert into public.audit_monitoria_review_revisions(review_id,actor_id,reason,previous_review,revised_review)
    values(p_review_id,p_actor_id,btrim(p_reason),to_jsonb(old_row),to_jsonb(new_row));
  return jsonb_build_object('ok',true,'reviewId',new_row.id,'scoreApproved',new_row.score_approved,'approvedAt',new_row.approved_at);
end;
$$;
revoke execute on function public.audit_monitoria_revise_approved(uuid,uuid,timestamptz,text,jsonb,numeric,numeric,text) from public,anon,authenticated;
grant execute on function public.audit_monitoria_revise_approved(uuid,uuid,timestamptz,text,jsonb,numeric,numeric,text) to service_role;

-- Verify privileges and test against a synthetic row in a rolled-back subtransaction.
do $test$
declare
  actor uuid;
  fake_id uuid := gen_random_uuid();
  initial_at timestamptz := clock_timestamp();
  response jsonb;
  actual_score numeric;
  history_count bigint;
begin
  if has_table_privilege('anon','public.audit_monitoria_review_revisions','SELECT')
     or has_table_privilege('authenticated','public.audit_monitoria_review_revisions','SELECT')
     or has_table_privilege('service_role','public.audit_monitoria_review_revisions','UPDATE')
     or has_table_privilege('service_role','public.audit_monitoria_review_revisions','DELETE')
     or has_function_privilege('anon','public.audit_monitoria_revise_approved(uuid,uuid,timestamptz,text,jsonb,numeric,numeric,text)','EXECUTE')
     or has_function_privilege('authenticated','public.audit_monitoria_revise_approved(uuid,uuid,timestamptz,text,jsonb,numeric,numeric,text)','EXECUTE')
     or not has_function_privilege('service_role','public.audit_monitoria_revise_approved(uuid,uuid,timestamptz,text,jsonb,numeric,numeric,text)','EXECUTE')
  then raise exception 'Unexpected revision privileges'; end if;
  select user_id into actor from public.audit_users where is_active and lower(role::text)='admin' limit 1;
  if actor is null then raise exception 'No active Quality administrator for revision test'; end if;
  begin
    insert into public.audit_monitoria_reviews(id,client_request_id,created_by,channel,source_id,sector,collaborator_name,reviewer_name,monitored_at,evidence_reference,evidence_scope,evidence_acknowledged,ruleset_version,score_suggested,score_approved,critical_suspected,critical_confirmed,critical_findings,criteria,review_status,approved_by,approved_at,reviewer_notes)
    values(fake_id,gen_random_uuid(),actor,'chat','revision_test_'||replace(fake_id::text,'-',''),'Teste isolado','Registro fictício','Teste Qualidade',current_date,null,'manual',true,'monitoria-suporte-2026-11-17',87.5,87.5,false,false,'[]'::jsonb,'[]'::jsonb,'approved',actor,initial_at,'Teste');
    response:=public.audit_monitoria_revise_approved(fake_id,gen_random_uuid(),initial_at,'Teste','[]',95,95,'Teste');
    if response->>'code' is distinct from 'forbidden' then raise exception 'Unauthorized revision was not denied'; end if;
    response:=public.audit_monitoria_revise_approved(fake_id,actor,initial_at,'','[]',95,95,'Teste');
    if response->>'code' is distinct from 'invalid' then raise exception 'Missing reason was not rejected'; end if;
    response:=public.audit_monitoria_revise_approved(fake_id,actor,initial_at,'Teste fictício','[]',95,95,'Teste');
    if response->>'ok' is distinct from 'true' then raise exception 'Synthetic revision failed'; end if;
    select score_approved into actual_score from public.audit_monitoria_reviews where id=fake_id;
    select count(*) into history_count from public.audit_monitoria_review_revisions where review_id=fake_id
      and (previous_review->>'score_approved')::numeric=87.5 and (revised_review->>'score_approved')::numeric=95;
    if actual_score is distinct from 95::numeric or history_count<>1 then raise exception 'Revision history is inconsistent'; end if;
    response:=public.audit_monitoria_revise_approved(fake_id,actor,initial_at,'Teste concorrente','[]',90,90,'Teste');
    if response->>'code' is distinct from 'conflict' then raise exception 'Stale revision was not rejected'; end if;
    if exists(select 1 from public.audit_monitoria_alerts where review_id=fake_id) then raise exception 'Unexpected synthetic alert'; end if;
    raise exception using errcode='PZ001',message='rollback_synthetic_revision';
  exception when sqlstate 'PZ001' then null;
  end;
  if exists(select 1 from public.audit_monitoria_reviews where id=fake_id)
     or exists(select 1 from public.audit_monitoria_review_revisions where review_id=fake_id)
  then raise exception 'Synthetic record was not rolled back'; end if;
end;
$test$;

commit;
