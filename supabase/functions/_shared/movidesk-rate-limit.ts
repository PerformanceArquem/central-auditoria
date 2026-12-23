// Shared, database-backed Movidesk request budget. Every Edge Function instance
// must acquire a slot immediately before each outbound API request.
export async function acquireMovideskRateLimit(
  supabaseUrl: string,
  serviceRoleKey: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const base = supabaseUrl.trim().replace(/\/$/, '');
  if (!base || !serviceRoleKey) throw new Error('Movidesk global rate limiter is not configured');
  const response = await fetcher(base + '/rest/v1/rpc/audit_movidesk_rate_limit', {
    method: 'POST',
    headers: {
      apikey: serviceRoleKey,
      ...(serviceRoleKey.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + serviceRoleKey }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_limit: 8, p_window_seconds: 60 }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Movidesk global rate limiter unavailable (HTTP ' + response.status + ')');
  const result = await response.json();
  const row = Array.isArray(result) ? result[0] : result;
  if (!row || typeof row.allowed !== 'boolean') throw new Error('Invalid Movidesk rate limiter response');
  if (!row.allowed) {
    const error = new Error('Movidesk request budget exhausted; retry in ' + Number(row.retry_after_seconds || 1) + ' seconds');
    Object.assign(error, { code: 'rate-limit', retryAfterSeconds: Number(row.retry_after_seconds || 1) });
    throw error;
  }
}
