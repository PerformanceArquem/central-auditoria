const HOMOLOGATION_HOST = "central-auditoria-homologacao.performance-6d5.workers.dev";
const PRODUCTION_HOST = "central-auditoria.performance-6d5.workers.dev";
const AUTH_JSON_PATHS = new Set(["/api/public-config", "/api/auth"]);

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

async function normalizeAuthApiResponse(response, pathname) {
  const raw = await response.text();
  let payload = null;
  let validJson = false;

  if (raw.trim()) {
    try {
      payload = JSON.parse(raw);
      validJson = !!payload && typeof payload === "object" && !Array.isArray(payload);
    } catch {
      validJson = false;
    }
  }

  if (!validJson) {
    const status = response.ok ? 502 : response.status;
    return json(status, {
      error: pathname === "/api/public-config"
        ? "A configuração de autenticação está indisponível no servidor."
        : "O serviço de autenticação retornou uma resposta inválida."
    });
  }

  if (pathname === "/api/public-config" &&
      (typeof payload.supabaseUrl !== "string" ||
       typeof payload.supabaseAnonKey !== "string" ||
       !payload.supabaseAnonKey.trim())) {
    return json(502, { error: "A configuração pública do Supabase está incompleta no servidor." });
  }

  const headers = new Headers(response.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(raw, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function rewriteRedirect(response) {
  const location = response.headers.get("location");
  if (!location) return response;

  let parsed;
  try {
    parsed = new URL(location);
  } catch {
    return response;
  }

  if (parsed.hostname !== HOMOLOGATION_HOST) return response;
  parsed.hostname = PRODUCTION_HOST;
  const headers = new Headers(response.headers);
  headers.set("Location", parsed.toString());
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export default {
  async fetch(request, env) {
    if (!env.HOMOLOGATION || typeof env.HOMOLOGATION.fetch !== "function") {
      return json(503, { error: "O serviço central de autenticação não está conectado." });
    }

    try {
      const response = await env.HOMOLOGATION.fetch(request);
      const pathname = new URL(request.url).pathname;
      if (AUTH_JSON_PATHS.has(pathname)) {
        return normalizeAuthApiResponse(response, pathname);
      }
      return rewriteRedirect(response);
    } catch (error) {
      const pathname = new URL(request.url).pathname;
      console.error("[central-auditoria-proxy]", JSON.stringify({
        path: pathname,
        failure: error?.name || "upstream"
      }));
      return json(502, {
        error: AUTH_JSON_PATHS.has(pathname)
          ? "Não foi possível consultar o serviço de autenticação. Tente novamente."
          : "O serviço central está temporariamente indisponível."
      });
    }
  }
};
