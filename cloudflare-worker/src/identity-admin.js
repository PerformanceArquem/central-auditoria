const MAX_REASON = 1800;

function resultError(status, error) {
  return { ok: false, status, error };
}

function cleanText(value, max, { required = false } = {}) {
  if (typeof value !== "string") return required ? null : "";
  const text = value.trim();
  if ((!text && required) || text.length > max) return null;
  return text;
}

function authorizedAdmin(principal, targetUserId) {
  if (!principal?.userId || principal.role?.toLowerCase() !== "admin") {
    return resultError(403, "admin_required");
  }
  if (targetUserId && principal.userId === targetUserId) {
    return resultError(403, "self_identity_management_forbidden");
  }
  return null;
}

function auditStatement(env, {
  eventId, actorId, targetId, linkId, eventType, reason, previousState, newState,
}) {
  return env.DB.prepare(`
    INSERT INTO identity_audit_events (
      event_id, actor_user_id, target_user_id, identity_link_id,
      event_type, reason, previous_state, new_state
    )
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
    WHERE changes() = 1
  `).bind(
    eventId, actorId, targetId, linkId, eventType, reason,
    previousState == null ? null : JSON.stringify(previousState),
    newState == null ? null : JSON.stringify(newState),
  );
}

async function commitAndVerify(env, statements, expectedChanges) {
  try {
    const results = await env.DB.batch(statements);
    const actual = results.map((item) => Number(item?.meta?.changes ?? 0));
    if (actual.length !== expectedChanges.length ||
        actual.some((count, index) => count !== expectedChanges[index])) {
      return resultError(409, "identity_state_conflict");
    }
    return { ok: true };
  } catch (error) {
    const message = String(error?.message || "");
    if (/unique|constraint|foreign key/i.test(message)) {
      return resultError(409, "identity_constraint_conflict");
    }
    return resultError(503, "identity_operation_failed");
  }
}

function assertPreviousAuditInsert(env) {
  // Abort the batch if the preceding audit INSERT did not insert exactly one row.
  return env.DB.prepare(`
    INSERT INTO identity_audit_events (event_id, event_type)
    SELECT NULL, NULL WHERE changes() <> 1
  `);
}

function validateEnvironment(env) {
  if (!env?.DB || typeof env.DB.prepare !== "function" ||
      typeof env.DB.batch !== "function") {
    return resultError(503, "identity_database_unavailable");
  }
  return null;
}

/**
 * Create an identity link for an existing active internal user.
 * This never creates users or assigns roles.
 */
export async function linkIdentity(env, principal, input) {
  const targetUserId = cleanText(input?.targetUserId, 255, { required: true });
  const issuer = cleanText(input?.issuer, 512, { required: true });
  const subject = cleanText(input?.subject, 255, { required: true });
  const reason = cleanText(input?.reason, MAX_REASON, { required: true });
  if (!targetUserId || !issuer || !subject || reason === null) {
    return resultError(400, "invalid_identity_link_input");
  }
  const denied = authorizedAdmin(principal, targetUserId);
  if (denied) return denied;
  const unavailable = validateEnvironment(env);
  if (unavailable) return unavailable;
  let issuerUrl;
  try { issuerUrl = new URL(issuer); } catch { return resultError(400, "invalid_identity_issuer"); }
  if (issuerUrl.protocol !== "https:" || issuerUrl.origin !== issuer) {
    return resultError(400, "invalid_identity_issuer");
  }

  const linkId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const inserted = env.DB.prepare(`
    INSERT INTO identity_links (id, issuer, subject, audit_user_id, status, linked_by)
    SELECT ?1, ?2, ?3, au.user_id, 'active', ?4
    FROM audit_users au
    WHERE au.user_id = ?5 AND au.is_active = 1
  `).bind(linkId, issuer, subject, principal.userId, targetUserId);
  const audit = auditStatement(env, {
    eventId, actorId: principal.userId, targetId: targetUserId, linkId,
    eventType: "linked", reason,
    previousState: null,
    newState: { issuer, subject, status: "active" },
  });
  const guard = assertPreviousAuditInsert(env);
  const committed = await commitAndVerify(env, [inserted, audit, guard], [1, 1, 0]);
  return committed.ok ? { ok: true, status: 201, linkId } : committed;
}

/** Suspend an active identity while preserving its history. */
export async function suspendIdentity(env, principal, input) {
  return changeIdentityStatus(env, principal, input, {
    from: ["active"], to: "suspended", eventType: "suspended",
  });
}

/** Reactivate a suspended identity; unique active-link constraint is enforced by D1. */
export async function reactivateIdentity(env, principal, input) {
  return changeIdentityStatus(env, principal, input, {
    from: ["suspended"], to: "active", eventType: "reactivated",
  });
}

/** Revoke an active or suspended identity permanently. */
export async function revokeIdentity(env, principal, input) {
  return changeIdentityStatus(env, principal, input, {
    from: ["active", "suspended"], to: "revoked", eventType: "revoked",
  });
}

async function changeIdentityStatus(env, principal, input, transition) {
  const linkId = cleanText(input?.linkId, 255, { required: true });
  const targetUserId = cleanText(input?.targetUserId, 255, { required: true });
  const reason = cleanText(input?.reason, MAX_REASON, { required: true });
  if (!linkId || !targetUserId || !reason) return resultError(400, "invalid_identity_status_input");
  const denied = authorizedAdmin(principal, targetUserId);
  if (denied) return denied;
  const unavailable = validateEnvironment(env);
  if (unavailable) return unavailable;

  const eventId = crypto.randomUUID();
  const update = env.DB.prepare(`
    UPDATE identity_links
       SET status = ?1, status_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           status_changed_by = ?2, status_reason = ?3
     WHERE id = ?4 AND audit_user_id = ?5 AND status IN (${transition.from.map((_, i) => `?${i + 6}`).join(", ")})
  `).bind(transition.to, principal.userId, reason, linkId, targetUserId, ...transition.from);
  const audit = auditStatement(env, {
    eventId, actorId: principal.userId, targetId: targetUserId, linkId,
    eventType: transition.eventType, reason,
    previousState: { status: transition.from.length === 1 ? transition.from[0] : "active_or_suspended" },
    newState: { status: transition.to },
  });
  const guard = assertPreviousAuditInsert(env);
  const committed = await commitAndVerify(env, [update, audit, guard], [1, 1, 0]);
  return committed.ok ? { ok: true, status: 200, linkId, lifecycle: transition.to } : committed;
}

/**
 * Atomically revoke the current active link and create its replacement.
 * The target account and role remain unchanged.
 */
export async function replaceIdentity(env, principal, input) {
  const targetUserId = cleanText(input?.targetUserId, 255, { required: true });
  const oldLinkId = cleanText(input?.oldLinkId, 255, { required: true });
  const issuer = cleanText(input?.issuer, 512, { required: true });
  const subject = cleanText(input?.subject, 255, { required: true });
  const reason = cleanText(input?.reason, MAX_REASON, { required: true });
  if (!targetUserId || !oldLinkId || !issuer || !subject || !reason) {
    return resultError(400, "invalid_identity_replacement_input");
  }
  const denied = authorizedAdmin(principal, targetUserId);
  if (denied) return denied;
  const unavailable = validateEnvironment(env);
  if (unavailable) return unavailable;
  let issuerUrl;
  try { issuerUrl = new URL(issuer); } catch { return resultError(400, "invalid_identity_issuer"); }
  if (issuerUrl.protocol !== "https:" || issuerUrl.origin !== issuer) {
    return resultError(400, "invalid_identity_issuer");
  }

  const newLinkId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const revokeOld = env.DB.prepare(`
    UPDATE identity_links
       SET status = 'revoked', status_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
           status_changed_by = ?1, status_reason = ?2
     WHERE id = ?3 AND audit_user_id = ?4 AND status = 'active'
  `).bind(principal.userId, reason, oldLinkId, targetUserId);
  const insertNew = env.DB.prepare(`
    INSERT INTO identity_links (id, issuer, subject, audit_user_id, status, linked_by)
    SELECT ?1, ?2, ?3, au.user_id, 'active', ?4
      FROM audit_users au
     WHERE au.user_id = ?5 AND au.is_active = 1 AND changes() = 1
  `).bind(newLinkId, issuer, subject, principal.userId, targetUserId);
  const audit = auditStatement(env, {
    eventId, actorId: principal.userId, targetId: targetUserId, linkId: newLinkId,
    eventType: "replaced", reason,
    previousState: { linkId: oldLinkId, status: "active" },
    newState: { linkId: newLinkId, issuer, subject, status: "active" },
  });
  const guard = assertPreviousAuditInsert(env);
  const committed = await commitAndVerify(env, [revokeOld, insertNew, audit, guard], [1, 1, 1, 0]);
  return committed.ok ? { ok: true, status: 200, oldLinkId, newLinkId } : committed;
}

/** Admin-only audit history; never returns secrets or authentication tokens. */
export async function listIdentityEvents(env, principal, input = {}) {
  const denied = authorizedAdmin(principal);
  if (denied) return denied;
  const unavailable = validateEnvironment(env);
  if (unavailable) return unavailable;
  const targetUserId = cleanText(input.targetUserId, 255);
  if (targetUserId === null) return resultError(400, "invalid_target_user");
  const limit = Number.isInteger(input.limit) ? Math.min(Math.max(input.limit, 1), 100) : 50;
  try {
    const query = targetUserId
      ? env.DB.prepare(`SELECT event_id, actor_user_id, target_user_id, identity_link_id,
          event_type, reason, previous_state, new_state, created_at
        FROM identity_audit_events WHERE target_user_id = ?1
        ORDER BY created_at DESC LIMIT ?2`).bind(targetUserId, limit)
      : env.DB.prepare(`SELECT event_id, actor_user_id, target_user_id, identity_link_id,
          event_type, reason, previous_state, new_state, created_at
        FROM identity_audit_events ORDER BY created_at DESC LIMIT ?1`).bind(limit);
    const result = await query.all();
    return { ok: true, status: 200, events: Array.isArray(result?.results) ? result.results : [] };
  } catch {
    return resultError(503, "identity_audit_lookup_failed");
  }
}

/** Admin-only inventory of identity links; no tokens or secrets are returned. */
export async function listIdentityLinks(env, principal, input = {}) {
  const denied = authorizedAdmin(principal);
  if (denied) return denied;
  const unavailable = validateEnvironment(env);
  if (unavailable) return unavailable;
  const targetUserId = cleanText(input.targetUserId, 255);
  if (targetUserId === null) return resultError(400, "invalid_target_user");
  const status = input.status == null ? "" : cleanText(input.status, 16);
  if (status === null || (status && !["active", "suspended", "revoked"].includes(status))) {
    return resultError(400, "invalid_identity_status");
  }
  const limit = Number.isInteger(input.limit) ? Math.min(Math.max(input.limit, 1), 100) : 50;
  try {
    let query;
    if (targetUserId && status) {
      query = env.DB.prepare(`SELECT id, issuer, subject, audit_user_id, status, linked_at,
          linked_by, status_changed_at, status_changed_by, status_reason
        FROM identity_links WHERE audit_user_id = ?1 AND status = ?2
        ORDER BY linked_at DESC LIMIT ?3`).bind(targetUserId, status, limit);
    } else if (targetUserId) {
      query = env.DB.prepare(`SELECT id, issuer, subject, audit_user_id, status, linked_at,
          linked_by, status_changed_at, status_changed_by, status_reason
        FROM identity_links WHERE audit_user_id = ?1
        ORDER BY linked_at DESC LIMIT ?2`).bind(targetUserId, limit);
    } else if (status) {
      query = env.DB.prepare(`SELECT id, issuer, subject, audit_user_id, status, linked_at,
          linked_by, status_changed_at, status_changed_by, status_reason
        FROM identity_links WHERE status = ?1
        ORDER BY linked_at DESC LIMIT ?2`).bind(status, limit);
    } else {
      query = env.DB.prepare(`SELECT id, issuer, subject, audit_user_id, status, linked_at,
          linked_by, status_changed_at, status_changed_by, status_reason
        FROM identity_links ORDER BY linked_at DESC LIMIT ?1`).bind(limit);
    }
    const result = await query.all();
    return { ok: true, status: 200, identities: Array.isArray(result?.results) ? result.results : [] };
  } catch {
    return resultError(503, "identity_list_lookup_failed");
  }
}
