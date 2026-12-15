import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { onRequestGet } from "./manifest.ts";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

const manifest = {
  schemaVersion: 1,
  templateVersion: "v2",
  brand: {
    name: "ARQUEM",
    colors: {
      primary: "#123456",
      secondary: "#234567",
      accent: "#345678",
      background: "#ffffff",
      text: "#111111",
    },
    fontFamily: "Arial",
    spacingUnit: 8,
  },
  pdf: {},
  excel: {},
  email: { maxWidth: 640, shellPath: "v2/email.html" },
  assets: [{ path: "v2/email.html", contentType: "text/html" }],
};

Deno.test("retorna 401 quando Authorization está ausente", async () => {
  const response = await onRequestGet({
    request: new Request("https://preview.example/api/report-templates/v2/manifest"),
    env,
  });
  assertEquals(response.status, 401);
});

Deno.test("retorna 503 quando configuração pública do Supabase está ausente", async () => {
  const response = await onRequestGet({
    request: new Request("https://preview.example/api/report-templates/v2/manifest", {
      headers: { Authorization: "Bearer user-jwt" },
    }),
    env: { SUPABASE_URL: "", SUPABASE_PUBLISHABLE_KEY: "" },
  });
  assertEquals(response.status, 503);
});

Deno.test("bloqueia usuário autenticado sem perfil administrador antes do Storage", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "viewer-user" }), { status: 200 });
    }
    if (url.endsWith("/rest/v1/rpc/audit_is_email_admin")) {
      return new Response("false", { status: 200 });
    }
    throw new Error("Storage não deveria ser consultado para usuário sem permissão");
  };
  try {
    const response = await onRequestGet({
      request: new Request("https://preview.example/api/report-templates/v2/manifest", {
        headers: { Authorization: "Bearer viewer-jwt" },
      }),
      env,
    });
    assertEquals(response.status, 403);
    assertEquals(calls.length, 2);
    assertEquals(calls.some((url) => url.includes("/storage/v1/")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("valida sessão e lê manifesto com JWT do usuário via RLS", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "test-user" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.endsWith("/rest/v1/rpc/audit_is_email_admin")) {
      return new Response("true", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: { "Content-Type": "application/json", "Content-Length": "400" },
    });
  };

  try {
    const response = await onRequestGet({
      request: new Request("https://preview.example/api/report-templates/v2/manifest", {
        headers: { Authorization: "Bearer user-jwt" },
      }),
      env,
    });
    assertEquals(response.status, 200);
    assertEquals(response.headers.get("Cache-Control"), "private, no-store, max-age=0");
    assertEquals(calls.length, 3);
    assertEquals(calls[0].init?.headers instanceof Object, true);
    const permissionHeaders = calls[1].init?.headers as Record<string, string>;
    assertEquals(calls[1].url, "https://example.supabase.co/rest/v1/rpc/audit_is_email_admin");
    assertEquals(permissionHeaders.Authorization, "Bearer user-jwt");
    const storageHeaders = calls[2].init?.headers as Record<string, string>;
    assertEquals(storageHeaders.apikey, env.SUPABASE_PUBLISHABLE_KEY);
    assertEquals(storageHeaders.Authorization, "Bearer user-jwt");
    assertEquals(calls[2].url, "https://example.supabase.co/storage/v1/object/report-templates/v2/manifest.json");
    const body = await response.json();
    assertEquals(body.templateVersion, "v2");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("retorna 403 quando RLS nega leitura do Storage", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    if (String(input).endsWith("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "test-user" }), { status: 200 });
    }
    if (String(input).endsWith("/rest/v1/rpc/audit_is_email_admin")) {
      return new Response("true", { status: 200 });
    }
    return new Response("forbidden", { status: 403 });
  };
  try {
    const response = await onRequestGet({
      request: new Request("https://preview.example/api/report-templates/v2/manifest", {
        headers: { Authorization: "Bearer user-jwt" },
      }),
      env,
    });
    assertEquals(response.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
