import test from "node:test";
import assert from "node:assert/strict";
import { isAdmin, resolvePrincipal } from "../src/access-auth.js";

const request = new Request("https://api.invalid");
const issuer = "https://arquem.cloudflareaccess.com";
const subject = "cf-user-uuid-123";

function makeEnv(rows = [{
  user_id: "user-123",
  role: "admin",
  is_active: 1,
  link_status: "active",
}]) {
  return {
    ACCESS_AUD: "aud-hml",
    ACCESS_TEAM_DOMAIN: issuer,
    DB: {
      prepare(sql) {
        assert.match(sql, /identity_links/);
        assert.match(sql, /audit_users/);
        return {
          bind(boundIssuer, boundSubject) {
            assert.equal(boundIssuer, issuer);
            assert.equal(boundSubject, subject);
            return { async all() { return { results: rows }; } };
          },
        };
      },
    },
  };
}

function makeCtx(identity = {
  user_uuid: subject,
  email: "person@example.test",
}, aud = "aud-hml") {
  return { access: { aud, async getIdentity() { return identity; } } };
}

test("resolve usuário pelo user_uuid retornado pela identidade completa do Access", async () => {
  const result = await resolvePrincipal(request, makeEnv(), makeCtx());
  assert.equal(result.ok, true);
  assert.equal(result.principal.userId, "user-123");
  assert.equal(result.principal.role, "admin");
  assert.equal(result.principal.subject, subject);
  assert.equal(result.principal.issuer, issuer);
  assert.equal(result.principal.email, "person@example.test");
});

test("não usa email nem sub isolado como chave alternativa", async () => {
  const result = await resolvePrincipal(
    request,
    makeEnv(),
    makeCtx({ sub: subject, email: "person@example.test" }),
  );
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_subject_missing");
});

test("nega requisição sem contexto autenticado do Access", async () => {
  const result = await resolvePrincipal(request, makeEnv(), {});
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
});

test("nega audience diferente da configurada", async () => {
  const result = await resolvePrincipal(request, makeEnv(), makeCtx(undefined, "aud-unknown"));
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_configuration_invalid");
});

test("nega issuer que não seja uma origem HTTPS", async () => {
  const env = { ...makeEnv(), ACCESS_TEAM_DOMAIN: "http://arquem.cloudflareaccess.com" };
  const result = await resolvePrincipal(request, env, makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_configuration_invalid");
});

test("nega identidade sem user_uuid estável", async () => {
  const result = await resolvePrincipal(request, makeEnv(), makeCtx({ email: "person@example.test" }));
  assert.equal(result.ok, false);
  assert.equal(result.error, "access_subject_missing");
});

test("nega usuário com vínculo suspenso", async () => {
  const result = await resolvePrincipal(request, makeEnv([{
    user_id: "user-123", role: "admin", is_active: 1, link_status: "suspended",
  }]), makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.error, "identity_inactive");
});

test("nega usuário inativo mesmo com vínculo ativo", async () => {
  const result = await resolvePrincipal(request, makeEnv([{
    user_id: "user-123", role: "admin", is_active: 0, link_status: "active",
  }]), makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.error, "identity_inactive");
});

test("nega identidade não vinculada", async () => {
  const result = await resolvePrincipal(request, makeEnv([]), makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.error, "identity_not_linked");
});

test("falha fechada diante de vínculos ambíguos", async () => {
  const row = { user_id: "user-123", role: "admin", is_active: 1, link_status: "active" };
  const result = await resolvePrincipal(request, makeEnv([row, row]), makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.equal(result.error, "identity_link_ambiguous");
});

test("nega quando o binding D1 não está configurado", async () => {
  const env = { ...makeEnv(), DB: undefined };
  const result = await resolvePrincipal(request, env, makeCtx());
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
});

test("papel admin vem exclusivamente do registro interno", () => {
  assert.equal(isAdmin({ role: "admin" }), true);
  assert.equal(isAdmin({ role: "manager" }), false);
  assert.equal(isAdmin({ role: "user" }), false);
});
