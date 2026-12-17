import type { ManifestFetch } from "./report-template-manifest.ts";

/**
 * Builds a server-only Storage fetcher. The key is kept in the closure and is
 * never returned, logged, or attached to an error message.
 */
export function createAuthenticatedTemplateFetcher(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): ManifestFetch {
  if (!apiKey.trim()) throw new Error("Storage authentication key is required");
  return (url, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("apikey", apiKey);
    headers.set("Authorization", `Bearer ${apiKey}`);
    return fetchImpl(url, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(12_000),
    });
  };
}
