import test from "node:test";
import assert from "node:assert/strict";
import { isAdmin, resolvePrincipal } from "../src/access-auth.js";

const envBase = {
  ACCESS_AUD: "aud-hml",
  ACCESS_TEAM_DOMAIN: "https://arquem.cloudflareaccess.com",
  DB: {
    prepare(sql) {
      return {
        bind(issuer, subject) {
          return {
            async all() {
              return { results: [{ user_id: "user-123", role: "admin", is_active: 1, link_status: "active" }] };
            },
          };
        },
      };
    },
  },
};

const makeCtx = (identity = { sub: "cf-user-123", email: "person@example.test" }, aud = "aud-hml") => ({
  access: { aud, async getIdentity() { return identity; } },
});

test("resolve usuário somente após Access autenticado e vínculo ativo", async () => {
  const result = await resolvePrincipal(new Request("https://api.invalid"), envBase, makeCtx());
  assert.equal(result.ok, true);
  assert.equal(result.principal.userId, "user-123");
  assert.equal(result.principal.role, "admin");
  assert.equal(result.principal.subject, "cf-user-123");
  assert.equal(result.principal.issuer, "https://arquem.cloudflareaccess.com");
});

test("nega requisição sem contexto autenticado do Access", async () => {
  const result = await resolvePrincipal(new Request("https://api.invalid"), envBase, {});
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
});

test("nega audience diferente da configurada", async () => {
  const result = await resolvePrincipal(new Request("https://api.invalid"), envBase, makeCtx(undefined, "aud-unknown"));
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_configuration_invalid");
});

test("nega identidade sem subject estável", async () => {
  const result = await resolvePrincipal(new Request("https://api.invalid"), envBase, makeCtx({ email: "person@example.test" }));
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_subject_missing");
});

test("nega quando o binding D1 não está configurado", async () => {
  const env = { ...envBase, DB: undefined };
  const result = await resolvePrincipal(new Request("https://api.invalid"), env, makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
});

test("papel admin vem exclusivamente do registro interno", () => {
  assert.equal(isAdmin({ role: "admin" }), true);
  assert.equal(isAdmin({ role: "manager" }), false);
  assert.equal(isAdmin({ role: "user" }), false);
});
