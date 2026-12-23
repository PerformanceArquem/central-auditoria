-- Shared Movidesk API budget across Edge Functions.
-- Sliding window (not fixed buckets) prevents bursts across minute boundaries.
-- Reserve two of the documented ten requests/minute for safety/manual traffic.
create table if not exists public.audit_movidesk_api_rate_limit (
  limiter_key text primary key,
  request_timestamps timestamptz[] not null default '{}'::timestamptz[],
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
  v_recent timestamptz[];
  v_retry integer;
begin
  if p_limit < 1 or p_limit > 8 or p_window_seconds < 10 or p_window_seconds > 60 then
    raise exception 'Invalid Movidesk rate limit parameters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('central-auditoria:movidesk-api-global', 0));

  select request_timestamps into v_recent
    from public.audit_movidesk_api_rate_limit
    where limiter_key = 'global'
    for update;

  select coalesce(array_agg(ts order by ts), '{}'::timestamptz[])
    into v_recent
    from unnest(coalesce(v_recent, '{}'::timestamptz[])) as ts
    where ts > v_now - make_interval(secs => p_window_seconds);

  if coalesce(cardinality(v_recent), 0) < p_limit then
    v_recent := array_append(coalesce(v_recent, '{}'::timestamptz[]), v_now);
    insert into public.audit_movidesk_api_rate_limit(limiter_key, request_timestamps, updated_at)
      values ('global', v_recent, v_now)
      on conflict (limiter_key) do update
        set request_timestamps = excluded.request_timestamps,
            updated_at = excluded.updated_at;
    return query select true, 0, p_limit - cardinality(v_recent);
    return;
  end if;

  v_retry := greatest(1, ceil(extract(epoch from (v_recent[1] + make_interval(secs => p_window_seconds) - v_now)))::integer);
  update public.audit_movidesk_api_rate_limit
    set request_timestamps = v_recent, updated_at = v_now
    where limiter_key = 'global';
  return query select false, v_retry, 0;
end;
$$;

revoke all on function public.audit_movidesk_rate_limit(integer, integer) from public, anon, authenticated;
grant execute on function public.audit_movidesk_rate_limit(integer, integer) to service_role;
