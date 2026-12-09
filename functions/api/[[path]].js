export async function onRequest({ request }) {
  const path = new URL(request.url).pathname;
  return Response.json({
    ok: false,
    code: "API_NOT_DEPLOYED",
    error: "Esta rota ainda não foi publicada no backend Cloudflare/Supabase.",
    endpoint: path
  }, { status: 501, headers: { "Cache-Control": "no-store" } });
}
