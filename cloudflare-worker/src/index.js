import { resolvePrincipal } from "./access-auth.js";
import {
  suspendIdentity,
  reactivateIdentity,
  revokeIdentity,
  listIdentityEvents,
  listIdentityLinks,
} from "./identity-admin.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function routeError(result) {
  return json({ ok: false, error: result.error }, result.status || 500);
}

async function readJsonBody(request, maxBytes = 16 * 1024) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) return { ok: false, status: 413, error: "request_body_too_large" };
  let text;
  try { text = await request.text(); } catch {
    return { ok: false, status: 400, error: "invalid_request_body" };
  }
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    return { ok: false, status: 413, error: "request_body_too_large" };
  }
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, status: 400, error: "invalid_request_body" };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
}

async function handleIdentityAdmin(request, env, ctx, url) {
  if (!["GET", "POST"].includes(request.method)) {
    return json({ ok: false, error: "method_not_allowed" }, 405);
  }

  const auth = await resolvePrincipal(request, env, ctx);
  if (!auth.ok) return routeError(auth);

  const base = "/api/admin/identities";
  if (url.pathname === base || url.pathname === base + "/") {
    if (request.method !== "GET") {
      return json({ ok: false, error: "method_not_allowed" }, 405);
    }
    const result = await listIdentityLinks(env, auth.principal, {
      targetUserId: url.searchParams.get("userId") || undefined,
      status: url.searchParams.get("status") || undefined,
      limit: url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : undefined,
    });
    return result.ok ? json({ ok: true, identities: result.identities }) : routeError(result);
  }

  if (url.pathname === base + "/events") {
    if (request.method !== "GET") {
      return json({ ok: false, error: "method_not_allowed" }, 405);
    }
    const result = await listIdentityEvents(env, auth.principal, {
      targetUserId: url.searchParams.get("userId") || undefined,
      limit: url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : undefined,
    });
    return result.ok ? json({ ok: true, events: result.events }) : routeError(result);
  }

  const match = url.pathname.match(/^\/api\/admin\/identities\/([^/]+)\/(suspend|reactivate|revoke)$/);
  if (!match || request.method !== "POST") {
    return json({ ok: false, error: "not_found" }, 404);
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return routeError(parsed);
  const input = {
    linkId: decodeURIComponent(match[1]),
    targetUserId: parsed.body.targetUserId,
    reason: parsed.body.reason,
  };
  const operation = {
    suspend: suspendIdentity,
    reactivate: reactivateIdentity,
    revoke: revokeIdentity,
  }[match[2]];
  const result = await operation(env, auth.principal, input);
  return result.ok
    ? json({ ok: true, lifecycle: result.lifecycle, linkId: result.linkId })
    : routeError(result);
}

/**
 * Fail-closed Worker foundation. The identity admin API is available only
 * when Cloudflare Access authenticates the direct Worker invocation and D1
 * bindings/schema are deliberately configured.
 */
export async function handleRequest(request, env = {}, ctx = {}) {
  const url = new URL(request.url);

  if (url.pathname === "/health") {
    if (request.method !== "GET") {
      return json({ ok: false, error: "method_not_allowed" }, 405);
    }
    return json({
      ok: true,
      service: "central-auditoria-worker",
      stage: "identity-admin-preview",
      operational: false,
    });
  }

  if (url.pathname === "/api/admin/identities" ||
      url.pathname.startsWith("/api/admin/identities/")) {
    return handleIdentityAdmin(request, env, ctx, url);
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
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
