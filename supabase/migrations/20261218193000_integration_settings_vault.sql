-- Central de Auditoria ARQUEM: referências de credenciais no Supabase Vault.
-- Valores secretos ficam no Vault; a tabela pública guarda somente UUIDs e metadados.
-- Acesso REST é restrito ao backend usando a chave administrativa do Worker.

create table if not exists public.integration_secret_registry (
  integration_key text primary key
    check (integration_key in ('movidesk', 'zenvia_voice')),
  vault_secret_id uuid not null references vault.secrets(id) on delete restrict,
  portal_url text,
  updated_by text not null
    check (lower(updated_by) = 'performance@arquem.com.br'),
  updated_at timestamptz not null default now(),
  last_test_at timestamptz,
  last_test_ok boolean,
  constraint integration_secret_registry_portal_https
    check (portal_url is null or portal_url ~ '^https://[A-Za-z0-9.-]+/?$')
);

create table if not exists public.integration_config_audit (
  id bigint generated always as identity primary key,
  integration_key text not null
    check (integration_key in ('movidesk', 'zenvia_voice', 'supabase')),
  action text not null check (action in ('save', 'test')),
  result text not null check (result in ('success', 'failure')),
  actor_email text not null
    check (lower(actor_email) = 'performance@arquem.com.br'),
  created_at timestamptz not null default now()
);

create index if not exists integration_config_audit_created_at_idx
  on public.integration_config_audit (created_at desc);

alter table public.integration_secret_registry enable row level security;
alter table public.integration_config_audit enable row level security;

revoke all on table public.integration_secret_registry from public, anon, authenticated;
revoke all on table public.integration_config_audit from public, anon, authenticated;
grant select, insert, update on table public.integration_secret_registry to service_role;
grant select, insert on table public.integration_config_audit to service_role;
grant usage, select on sequence public.integration_config_audit_id_seq to service_role;

create or replace function public.integration_secret_put(
  p_integration_key text,
  p_secret text,
  p_portal_url text,
  p_actor_email text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, vault
as $$
declare
  v_secret_id uuid;
  v_name text;
  v_description text;
begin
  if p_integration_key not in ('movidesk', 'zenvia_voice') then
    raise exception 'Integração inválida';
  end if;
  if lower(coalesce(p_actor_email, '')) <> 'performance@arquem.com.br' then
    raise exception 'Administrador não autorizado';
  end if;
  if p_secret is null or length(p_secret) < 8 or length(p_secret) > 4096
     or position(chr(10) in p_secret) > 0
     or position(chr(13) in p_secret) > 0 then
    raise exception 'Credencial inválida';
  end if;
  if p_integration_key = 'movidesk'
     and p_portal_url is not null
     and p_portal_url !~ '^https://[A-Za-z0-9.-]+/?$' then
    raise exception 'Endereço do portal inválido';
  end if;

  v_name := 'arquem_central_' || p_integration_key;
  v_description := 'Credencial de integração da Central de Auditoria ARQUEM.';

  select vault_secret_id
    into v_secret_id
    from public.integration_secret_registry
   where integration_key = p_integration_key
   for update;

  if v_secret_id is null then
    v_secret_id := vault.create_secret(p_secret, v_name, v_description, null);
  else
    perform vault.update_secret(v_secret_id, p_secret, v_name, v_description, null);
  end if;

  insert into public.integration_secret_registry (
    integration_key, vault_secret_id, portal_url, updated_by, updated_at,
    last_test_at, last_test_ok
  ) values (
    p_integration_key, v_secret_id,
    case when p_integration_key = 'movidesk' then p_portal_url else null end,
    lower(p_actor_email), now(), null, null
  )
  on conflict (integration_key) do update set
    vault_secret_id = excluded.vault_secret_id,
    portal_url = excluded.portal_url,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at,
    last_test_at = null,
    last_test_ok = null;

  insert into public.integration_config_audit (
    integration_key, action, result, actor_email
  ) values (p_integration_key, 'save', 'success', lower(p_actor_email));
end;
$$;

create or replace function public.integration_secret_get(p_integration_key text)
returns text
language sql
security definer
set search_path = pg_catalog, public, vault
as $$
  select ds.decrypted_secret
    from public.integration_secret_registry r
    join vault.decrypted_secrets ds on ds.id = r.vault_secret_id
   where r.integration_key = p_integration_key
     and p_integration_key in ('movidesk', 'zenvia_voice')
   limit 1;
$$;

revoke all on function public.integration_secret_put(text, text, text, text) from public, anon, authenticated;
revoke all on function public.integration_secret_get(text) from public, anon, authenticated;
grant execute on function public.integration_secret_put(text, text, text, text) to service_role;
grant execute on function public.integration_secret_get(text) to service_role;
