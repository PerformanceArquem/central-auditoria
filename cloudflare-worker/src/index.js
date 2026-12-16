const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

/**
 * Deliberately small, fail-closed foundation.
 *
 * Authentication and data routes are not enabled yet. Do not bind production
 * resources or expose this scaffold as an operational API.
 */
export async function handleRequest(request) {
  const url = new URL(request.url);

  if (url.pathname === "/health") {
    if (request.method !== "GET") {
      return json({ ok: false, error: "method_not_allowed" }, 405);
    }

    return json({
      ok: true,
      service: "central-auditoria-worker",
      stage: "foundation",
      operational: false,
    });
  }

  if (url.pathname.startsWith("/api/")) {
    return json({
      ok: false,
      error: "not_implemented",
      message: "Esta rota ainda não foi habilitada.",
    }, 501);
  }

  return json({ ok: false, error: "not_found" }, 404);
}

export default {
  fetch(request) {
    return handleRequest(request);
  },
};
