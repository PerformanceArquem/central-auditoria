-- HML-only Zenvia extension directory and restricted access policies.
begin;

create table if not exists public.audit_monitoria_extension_links (
  extension_id text primary key,
  collaborator_name text not null,
  active boolean not null default true,
  confirmed_by uuid,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.audit_monitoria_extension_links enable row level security;
grant select, insert, update on public.audit_monitoria_extension_links to authenticated;
drop policy if exists hml_quality_admin_manage_extension_links
  on public.audit_monitoria_extension_links;
create policy hml_quality_admin_manage_extension_links
  on public.audit_monitoria_extension_links
  for all to authenticated
  using (public.is_active_quality_admin())
  with check (public.is_active_quality_admin());

grant select on public.audit_monitoria_manager_routes to authenticated;
drop policy if exists hml_quality_admin_or_own_manager_route
  on public.audit_monitoria_manager_routes;
create policy hml_quality_admin_or_own_manager_route
  on public.audit_monitoria_manager_routes
  for select to authenticated
  using (public.is_active_quality_admin() or manager_user_id = auth.uid());

drop policy if exists hml_quality_admin_or_routed_review_read
  on public.audit_monitoria_reviews;
create policy hml_quality_admin_or_routed_review_read
  on public.audit_monitoria_reviews
  for select to authenticated
  using (
    public.is_active_quality_admin()
    or exists (
      select 1 from public.audit_monitoria_manager_routes r
      where r.manager_user_id = auth.uid()
        and r.active is true
        and r.sector = audit_monitoria_reviews.sector
    )
  );

commit;
