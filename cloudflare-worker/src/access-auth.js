/**
 * Resolve an authenticated Cloudflare Access identity to an internal user.
 *
 * Cloudflare's full Access identity uses user_uuid. The application JWT also
 * exposes sub, but this resolver consumes only the documented full-identity
 * field returned by getIdentity(). Email is metadata, never an identity key.
 *
 * Access must authenticate the direct Worker invocation. Do not rely on
 * ctx.access propagation through Service Bindings or Static Assets.
 */
export async function resolvePrincipal(_request, env, ctx) {
  if (!ctx?.access || typeof ctx.access.getIdentity !== "function") {
    return { ok: false, status: 401, error: "access_authentication_required" };
  }

  if (!env?.DB || typeof env.DB.prepare !== "function") {
    return { ok: false, status: 503, error: "identity_database_unavailable" };
  }

  const expectedAudience = String(env.ACCESS_AUD || "").trim();
  const issuer = String(env.ACCESS_TEAM_DOMAIN || "").trim().replace(/\/$/, "");
  const actualAudience = String(ctx.access.aud || "").trim();

  let issuerUrl;
  try {
    issuerUrl = new URL(issuer);
  } catch {
    return { ok: false, status: 503, error: "access_configuration_invalid" };
  }

  if (issuerUrl.protocol !== "https:" || issuerUrl.origin !== issuer ||
      !expectedAudience || !actualAudience || actualAudience !== expectedAudience) {
    return { ok: false, status: 401, error: "access_configuration_invalid" };
  }

  let identity;
  try {
    identity = await ctx.access.getIdentity();
  } catch {
    return { ok: false, status: 401, error: "access_identity_unavailable" };
  }

  const subject = typeof identity?.user_uuid === "string"
    ? identity.user_uuid.trim()
    : "";

  if (!subject || subject.length > 255) {
    return { ok: false, status: 403, error: "access_subject_missing" };
  }

  try {
    const result = await env.DB.prepare(`
      SELECT
        au.user_id AS user_id,
        au.role AS role,
        au.is_active AS is_active,
        il.status AS link_status
      FROM identity_links il
      INNER JOIN audit_users au ON au.user_id = il.audit_user_id
      WHERE il.issuer = ?1
        AND il.subject = ?2
      LIMIT 2
    `).bind(issuer, subject).all();

    const rows = Array.isArray(result?.results) ? result.results : [];
    if (rows.length !== 1) {
      return {
        ok: false,
        status: rows.length > 1 ? 503 : 403,
        error: rows.length > 1 ? "identity_link_ambiguous" : "identity_not_linked",
      };
    }

    const linked = rows[0];
    if (linked.link_status !== "active" || linked.is_active !== 1) {
      return { ok: false, status: 403, error: "identity_inactive" };
    }

    return {
      ok: true,
      principal: {
        userId: String(linked.user_id),
        role: String(linked.role || ""),
        email: typeof identity.email === "string" ? identity.email : null,
        issuer,
        subject,
      },
    };
  } catch {
    return { ok: false, status: 503, error: "identity_lookup_failed" };
  }
}

export function isAdmin(principal) {
  return principal?.role?.toLowerCase() === "admin";
}
