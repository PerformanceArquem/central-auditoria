create schema if not exists monitoria_private;
revoke all on schema monitoria_private from public, anon, authenticated;
grant usage on schema monitoria_private to service_role;
create table if not exists monitoria_private.excluded_reviews (
 review_id uuid primary key,
 excluded_at timestamptz not null default now(),
 excluded_by uuid not null,
 review_snapshot jsonb not null,
 alerts_snapshot jsonb not null default '[]'::jsonb
);
alter table monitoria_private.excluded_reviews enable row level security;
revoke all on table monitoria_private.excluded_reviews from public, anon, authenticated, service_role;
grant select, insert on table monitoria_private.excluded_reviews to service_role;
create or replace function public.audit_monitoria_exclude_review(p_review_id uuid,p_actor_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 v_review public.audit_monitoria_reviews%rowtype;
 v_alerts jsonb;
begin
 if not exists (select 1 from public.audit_users where user_id=p_actor_id and is_active=true and lower(role::text)='admin') then
  return jsonb_build_object('ok',false,'code','forbidden');
 end if;
 select * into v_review from public.audit_monitoria_reviews where id=p_review_id for update;
 if not found then
  return jsonb_build_object('ok',false,'code','not_found');
 end if;
 perform 1 from public.audit_monitoria_alerts where review_id=p_review_id for update;
 select coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) into v_alerts from public.audit_monitoria_alerts a where a.review_id=p_review_id;
 insert into monitoria_private.excluded_reviews(review_id,excluded_by,review_snapshot,alerts_snapshot)
 values(p_review_id,p_actor_id,to_jsonb(v_review),v_alerts);
 delete from public.audit_monitoria_alerts where review_id=p_review_id;
 delete from public.audit_monitoria_reviews where id=p_review_id;
 return jsonb_build_object('ok',true,'reviewId',p_review_id);
end;
$$;
revoke all on function public.audit_monitoria_exclude_review(uuid,uuid) from public, anon, authenticated;
grant execute on function public.audit_monitoria_exclude_review(uuid,uuid) to service_role;