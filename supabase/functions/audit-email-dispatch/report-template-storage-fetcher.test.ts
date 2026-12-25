import { createAuthenticatedTemplateFetcher } from "./report-template-storage-fetcher.ts";

Deno.test("authenticated template fetcher adds server-side Storage headers", async () => {
  let capturedUrl = "";
  const captured = { headers: new Headers() };
  const fetcher = createAuthenticatedTemplateFetcher("test-server-key", async (input, init) => {
    capturedUrl = String(input);
    captured.headers = new Headers(init?.headers);
    return new Response("{}", { status: 200 });
  });
  const response = await fetcher("https://storage.example.test/storage/v1/object/report-templates/v2/manifest.json", {
    headers: { Accept: "application/json" },
  });
  if (!response.ok || !capturedUrl.includes("/manifest.json"))
    throw new Error("Storage request did not complete");
  if (captured.headers.get("apikey") !== "test-server-key" ||
      captured.headers.get("Authorization") !== "Bearer test-server-key" ||
      captured.headers.get("Accept") !== "application/json")
    throw new Error("Storage authentication or caller headers were not preserved");
});

Deno.test("authenticated template fetcher rejects an empty key", () => {
  let rejected = false;
  try { createAuthenticatedTemplateFetcher("   "); } catch { rejected = true; }
  if (!rejected) throw new Error("empty Storage key was accepted");
});
