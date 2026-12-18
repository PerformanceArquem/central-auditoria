import monitoriaCandidatesHandler from "../lib/monitoria-candidates-handler.js";
import monitoriaZenviaHandler from "../lib/monitoria-zenvia-handler.js";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function invoke(handler, request, env) {
  const url = new URL(request.url);
  const query = Object.fromEntries(url.searchParams.entries());
  const headers = Object.fromEntries(
    [...request.headers.entries()].map(([key, value]) => [key.toLowerCase(), value])
  );
  let body;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const raw = await request.text();
    if (raw) {
      try { body = JSON.parse(raw); } catch { body = raw; }
    }
  }
  const req = { method: request.method, query, headers, body, env };
  let status = 200;
  let response = null;
  const responseHeaders = new Headers();
  const res = {
    setHeader(name, value) { responseHeaders.set(name, String(value)); return this; },
    status(code) { status = code; return this; },
    json(data) {
      responseHeaders.set("Content-Type", "application/json; charset=utf-8");
      response = new Response(JSON.stringify(data), { status, headers: responseHeaders });
      return response;
    },
    send(data) {
      response = new Response(data, { status, headers: responseHeaders });
      return response;
    },
    end() {
      response = new Response(null, { status, headers: responseHeaders });
      return response;
    }
  };
  const returned = await handler(req, res);
  if (returned instanceof Response) return returned;
  return response || json(500, { ok: false, error: "Resposta inválida do serviço de Monitoria." });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/ticket-manager") {
      return json(404, { ok: false, error: "Rota não encontrada." });
    }
    const monitoria = url.searchParams.get("monitoria") || "";
    if (monitoria === "candidates") {
      return invoke(monitoriaCandidatesHandler, request, env);
    }
    if (monitoria === "zenvia") {
      if (!env.ZENVIA_VOICE_ACCESS_TOKEN) {
        return json(503, { ok: false, error: "Configure o segredo ZENVIA_VOICE_ACCESS_TOKEN no Worker de homologação." });
      }
      return invoke(monitoriaZenviaHandler, request, env);
    }
    return json(404, { ok: false, error: "Serviço de Monitoria não reconhecido." });
  }
};
