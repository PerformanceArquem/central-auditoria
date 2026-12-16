/**
 * Resolve an authenticated Cloudflare Access identity to an internal user.
 *
 * This module intentionally does not accept browser-supplied user IDs, roles,
 * email addresses, or actor IDs. Access must authenticate the direct request.
 * The API Worker must be directly protected by the Access application; do not
 * rely on ctx.access propagation through Service Bindings or Static Assets.
 */
export async function resolvePrincipal(request, env, ctx) {
  if (!ctx?.access || typeof ctx.access.getIdentity !== "function") {
    return { ok: false, status: 401, error: "access_authentication_required" };
  }

  if (!env?.DB || typeof env.DB.prepare !== "function") {
    return { ok: false, status: 503, error: "identity_database_unavailable" };
  }

  const expectedAudience = String(env.ACCESS_AUD || "").trim();
  const issuer = String(env.ACCESS_TEAM_DOMAIN || "").trim().replace(/\/$/, "");
  const actualAudience = String(ctx.access.aud || "").trim();

  if (!expectedAudience || !issuer || !actualAudience ||
      actualAudience !== expectedAudience) {
    return { ok: false, status: 401, error: "access_configuration_invalid" };
  }

  let identity;
  try {
    identity = await ctx.access.getIdentity();
  } catch {
    return { ok: false, status: 401, error: "access_identity_unavailable" };
  }

  const subject = typeof identity?.sub === "string" ? identity.sub.trim() : "";
  if (!subject || subject.length > 255) {
    return { ok: false, status: 403, error: "access_subject_missing" };
  }

  try {
    const row = await env.DB.prepare(`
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

    const rows = Array.isArray(row?.results) ? row.results : [];
    if (rows.length !== 1) {
      return {
        ok: false,
        status: rows.length > 1 ? 503 : 403,
        error: rows.length > 1 ? "identity_link_ambiguous" : "identity_not_linked",
      };
    }

    const principal = rows[0];
    if (principal.link_status !== "active" || principal.is_active !== 1) {
      return { ok: false, status: 403, error: "identity_inactive" };
    }

    return {
      ok: true,
      principal: {
        userId: String(principal.user_id),
        role: String(principal.role || ""),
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
