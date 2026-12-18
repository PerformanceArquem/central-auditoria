export async function onRequest(context) {
  const incoming = new URL(context.request.url);
  const monitoria = incoming.searchParams.get("monitoria") || "";

  // Only the isolated HML Monitoria endpoints are proxied here.
  // Other Ticket Manager requests keep their existing Pages routing.
  if (monitoria !== "candidates" && monitoria !== "zenvia") {
    return context.next();
  }

  const upstream = new URL(
    "https://central-auditoria-monitoria-hml.performance-6d5.workers.dev/api/ticket-manager"
  );
  upstream.search = incoming.search;

  const headers = new Headers(context.request.headers);
  headers.delete("host");
  headers.delete("content-length");

  const request = new Request(upstream, {
    method: context.request.method,
    headers,
    body: ["GET", "HEAD"].includes(context.request.method)
      ? undefined
      : await context.request.arrayBuffer(),
    redirect: "manual"
  });

  return fetch(request);
}
