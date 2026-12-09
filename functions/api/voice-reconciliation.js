export async function onRequest() {
  return Response.json({ ok: false, code: "VOICE_API_NOT_CONFIGURED", error: "A API de voz está pendente de configuração segura do token Zenvia, escopo DID e parâmetros de acesso. Nenhuma chamada foi realizada." }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
