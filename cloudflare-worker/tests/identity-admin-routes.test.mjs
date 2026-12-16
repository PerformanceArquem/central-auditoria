import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/index.js";

const issuer = "https://team.cloudflareaccess.com";
const accessIdentity = { user_uuid: "access-admin-uuid", email: "admin@example.test" };

function makeEnv({ role = "admin", listRows = [] } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return {
            async all() {
              if (/FROM identity_links il/.test(sql)) {
                return { results: [{
                  user_id: "internal-admin",
                  role,
                  is_active: 1,
                  link_status: "active",
                }] };
              }
              return { results: listRows };
            },
          };
        },
      };
    },
    async batch(statements) {
      calls.push({ batch: statements });
      return statements.map((_, i) => ({ meta: { changes: i === statements.length - 1 ? 0 : 1 } }));
    },
  };
  return { env: { DB, ACCESS_AUD: "aud-hml", ACCESS_TEAM_DOMAIN: issuer }, calls };
}

function ctx(aud = "aud-hml") {
  return { access: { aud, async getIdentity() { return accessIdentity; } } };
}
function req(path, method = "GET", body) {
  return new Request("https://worker.invalid" + path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test("admin API nega chamada sem Cloudflare Access", async () => {
  const response = await handleRequest(req("/api/admin/identities"));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "access_authentication_required");
});

test("admin API nega audience divergente", async () => {
  const { env } = makeEnv();
  const response = await handleRequest(req("/api/admin/identities"), env, ctx("wrong-aud"));
  assert.equal(response.status, 401);
});

test("GET identities retorna somente inventário autorizado", async () => {
  const row = { id: "link-1", audit_user_id: "user-2", status: "active" };
  const { env } = makeEnv({ listRows: [row] });
  const response = await handleRequest(req("/api/admin/identities?status=active"), env, ctx());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.identities, [row]);
});

test("POST suspend valida autenticação e registra operação no batch", async () => {
  const { env, calls } = makeEnv();
  const response = await handleRequest(req("/api/admin/identities/link-1/suspend", "POST", {
    targetUserId: "user-2",
    reason: "Solicitação validada",
  }), env, ctx());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.lifecycle, "suspended");
  assert.equal(calls.some((call) => Array.isArray(call.batch)), true);
});

test("rota administrativa não permite métodos não previstos", async () => {
  const response = await handleRequest(req("/api/admin/identities", "DELETE"), {}, ctx());
  assert.equal(response.status, 405);
});

test("rota administrativa rejeita JSON inválido", async () => {
  const { env } = makeEnv();
  const response = await handleRequest(new Request(
    "https://worker.invalid/api/admin/identities/link-1/suspend",
    { method: "POST", headers: { "content-type": "application/json" }, body: "{bad" },
  ), env, ctx());
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "invalid_json");
});

test("rota de vínculo direto não é exposta sem fluxo de prova de posse", async () => {
  const { env } = makeEnv();
  const response = await handleRequest(req("/api/admin/identities/link", "POST", {
    targetUserId: "user-2", issuer, subject: "arbitrary-subject", reason: "test",
  }), env, ctx());
  assert.equal(response.status, 404);
});

test("GET histórico administrativo requer principal autenticado", async () => {
  const { env } = makeEnv({ listRows: [{ event_type: "suspended" }] });
  const response = await handleRequest(req("/api/admin/identities/events"), env, ctx());
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).events, [{ event_type: "suspended" }]);
});
