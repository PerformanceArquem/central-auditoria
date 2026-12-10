-- Directory for authenticated server-side voice identity matching.
-- Read-only and SECURITY INVOKER; no public or authenticated client execution.
create or replace function public.audit_monitoria_identity_directory()
returns jsonb language sql stable security invoker set search_path = '' as $$
 with identities as (
  select distinct nullif(btrim(payload->'owner'->>'businessName'),'') as name,
   nullif(lower(btrim(payload->'owner'->>'email')),'') as email
  from public.audit_direct_tickets where jsonb_typeof(payload->'owner')='object'
 ), people as (
  select name,email from identities where name is not null
  union select distinct btrim(collaborator_name),null::text
   from public.audit_direct_appointments
   where sector='Suporte' and nullif(btrim(collaborator_name),'') is not null
 )
 select jsonb_build_object('complete',true,'people',
  coalesce(jsonb_agg(jsonb_build_object('collaborator_name',name,'email',email) order by name,email),'[]'::jsonb))
 from people;
$$;
revoke all on function public.audit_monitoria_identity_directory() from public, anon, authenticated;
grant execute on function public.audit_monitoria_identity_directory() to service_role;
