-- Draft migration: validate in an isolated database before applying.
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
revoke all on public.audit_monitoria_review_revisions from public,anon,authenticated;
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
commit;
