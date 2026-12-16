import test from "node:test";
import assert from "node:assert/strict";
import {
  linkIdentity, suspendIdentity, reactivateIdentity, revokeIdentity,
  replaceIdentity, listIdentityEvents,
} from "../src/identity-admin.js";

const admin = { userId: "admin-1", role: "admin" };
const manager = { userId: "manager-1", role: "manager" };
const target = "user-target";
const linkId = "link-old";

function makeDb({ changes = [1, 1, 0], rows = [] } = {}) {
  const calls = [];
  const prepared = [];
  return {
    calls,
    prepared,
    prepare(sql) {
      return {
        sql,
        bind(...args) {
          const statement = { sql, args, async all() { return { results: rows }; } };
          prepared.push(statement);
          return statement;
        },
        async all() { return { results: rows }; },
      };
    },
    async batch(statements) {
      calls.push({ batch: statements });
      return changes.map((count) => ({ meta: { changes: count } }));
    },
  };
}
function env(db = makeDb()) { return { DB: db }; }

test("link exige admin e não permite auto-vínculo", async () => {
  assert.equal((await linkIdentity(env(), manager, {
    targetUserId: target, issuer: "https://team.example", subject: "u1", reason: "Validação",
  })).error, "admin_required");
  assert.equal((await linkIdentity(env(), admin, {
    targetUserId: admin.userId, issuer: "https://team.example", subject: "u1", reason: "Validação",
  })).error, "self_identity_management_forbidden");
});

test("link cria vínculo apenas para usuário interno existente e registra evento", async () => {
  const db = makeDb();
  const result = await linkIdentity(env(db), admin, {
    targetUserId: target, issuer: "https://team.example", subject: "uuid-1", reason: "Admissão",
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 201);
  assert.equal(db.calls[0].batch.length, 3);
  assert.match(db.calls[0].batch[0].sql, /FROM audit_users/);
  assert.match(db.calls[0].batch[1].sql, /identity_audit_events/);
});

test("link rejeita issuer não HTTPS", async () => {
  const result = await linkIdentity(env(), admin, {
    targetUserId: target, issuer: "http://team.example", subject: "uuid-1", reason: "Validação",
  });
  assert.equal(result.error, "invalid_identity_issuer");
});

test("suspensão e reativação são condicionais e auditadas", async () => {
  for (const [fn, lifecycle] of [[suspendIdentity, "suspended"], [reactivateIdentity, "active"], [revokeIdentity, "revoked"]]) {
    const db = makeDb();
    const result = await fn(env(db), admin, { targetUserId: target, linkId, reason: "Solicitação validada" });
    assert.equal(result.ok, true);
    assert.equal(result.lifecycle, lifecycle);
    assert.equal(db.calls[0].batch.length, 3);
    assert.match(db.calls[0].batch[0].sql, /WHERE id =/);
  }
});

test("conflito de estado não é tratado como sucesso", async () => {
  const result = await suspendIdentity(env(makeDb({ changes: [0, 0] })), admin, {
    targetUserId: target, linkId, reason: "Motivo",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
});

test("substituição revoga vínculo anterior e cria novo em um único batch", async () => {
  const db = makeDb({ changes: [1, 1, 1, 0] });
  const result = await replaceIdentity(env(db), admin, {
    targetUserId: target, oldLinkId: linkId, issuer: "https://team.example",
    subject: "uuid-new", reason: "Conta Access substituída",
  });
  assert.equal(result.ok, true);
  assert.equal(db.calls[0].batch.length, 4);
  assert.match(db.calls[0].batch[0].sql, /status = 'revoked'/);
  assert.match(db.calls[0].batch[1].sql, /changes\(\) = 1/);
  assert.match(db.calls[0].batch[3].sql, /changes\(\) <> 1/);
});

test("substituição falha fechada se vínculo antigo não puder ser revogado", async () => {
  const result = await replaceIdentity(env(makeDb({ changes: [0, 0, 0, 0] })), admin, {
    targetUserId: target, oldLinkId: linkId, issuer: "https://team.example",
    subject: "uuid-new", reason: "Substituição",
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
});

test("histórico é restrito a admin e limita a consulta", async () => {
  const db = makeDb({ rows: [{ event_type: "linked" }] });
  assert.equal((await listIdentityEvents(env(db), manager)).error, "admin_required");
  const result = await listIdentityEvents(env(db), admin, { limit: 999 });
  assert.equal(result.ok, true);
  assert.equal(result.events.length, 1);
  assert.match(db.prepared[0].sql, /LIMIT \?1/);
  assert.equal(db.prepared[0].args.at(-1), 100);
});
