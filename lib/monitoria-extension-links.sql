-- Proposed migration; apply only after review in a test database.
begin;
create table if not exists public.audit_monitoria_extension_links (
 extension_id text primary key check (extension_id ~ '^[0-9]{1,14}$'),
 collaborator_name text not null check (length(btrim(collaborator_name)) between 1 and 160),
 active boolean not null default true,
 confirmed_by uuid not null references auth.users(id),
 confirmed_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.audit_monitoria_extension_links enable row level security;
revoke all on public.audit_monitoria_extension_links from public, anon, authenticated;
grant select, insert, update on public.audit_monitoria_extension_links to service_role;
commit;
