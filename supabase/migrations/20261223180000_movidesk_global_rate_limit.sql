-- Shared Movidesk API budget across Edge Functions.
-- One global fixed window; reserve two of the documented ten requests/minute.
create table if not exists public.audit_movidesk_api_rate_limit (
  limiter_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count >= 0),
  updated_at timestamptz not null default now()
);
alter table public.audit_movidesk_api_rate_limit enable row level security;
revoke all on public.audit_movidesk_api_rate_limit from public, anon, authenticated;
grant select, insert, update, delete on public.audit_movidesk_api_rate_limit to service_role;

create or replace function public.audit_movidesk_rate_limit(
  p_limit integer default 8,
  p_window_seconds integer default 60
)
returns table(allowed boolean, retry_after_seconds integer, remaining integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_started timestamptz;
  v_count integer;
  v_retry integer;
begin
  if p_limit < 1 or p_limit > 8 or p_window_seconds < 10 or p_window_seconds > 60 then
    raise exception 'Invalid Movidesk rate limit parameters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('central-auditoria:movidesk-api-global', 0));

  select window_started_at, request_count
    into v_started, v_count
    from public.audit_movidesk_api_rate_limit
    where limiter_key = 'global'
    for update;

  if not found or v_now >= v_started + make_interval(secs => p_window_seconds) then
    insert into public.audit_movidesk_api_rate_limit(limiter_key, window_started_at, request_count, updated_at)
    values ('global', v_now, 1, v_now)
    on conflict (limiter_key) do update
      set window_started_at = excluded.window_started_at,
          request_count = 1,
          updated_at = excluded.updated_at;
    return query select true, 0, p_limit - 1;
    return;
  end if;

  if v_count < p_limit then
    update public.audit_movidesk_api_rate_limit
      set request_count = v_count + 1, updated_at = v_now
      where limiter_key = 'global';
    return query select true, 0, p_limit - v_count - 1;
    return;
  end if;

  v_retry := greatest(1, ceil(extract(epoch from (v_started + make_interval(secs => p_window_seconds) - v_now)))::integer);
  return query select false, v_retry, 0;
end;
$$;

revoke all on function public.audit_movidesk_rate_limit(integer, integer) from public, anon, authenticated;
grant execute on function public.audit_movidesk_rate_limit(integer, integer) to service_role;
