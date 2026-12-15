import { validateReportTemplateManifest } from "../../../../supabase/functions/audit-email-dispatch/report-template-manifest.ts";

interface Env {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const MAX_MANIFEST_BYTES = 64 * 1024;
const BUCKET = "report-templates";
const OBJECT_PATH = "v2/manifest.json";

const json = (body: unknown, status: number, extra: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Authorization",
      ...extra,
    },
  });

export async function onRequestGet({ request, env }: PagesContext): Promise<Response> {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return json({ error: "Autenticação obrigatória." }, 401);

  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return json({ error: "Integração de templates indisponível." }, 503);
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(env.SUPABASE_URL);
    if (baseUrl.protocol !== "https:") throw new Error("HTTPS obrigatório");
  } catch {
    return json({ error: "Configuração de integração inválida." }, 503);
  }

  const token = match[1];
  let authResponse: Response;
  try {
    authResponse = await fetch(new URL("/auth/v1/user", baseUrl), {
      method: "GET",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
  } catch {
    return json({ error: "Não foi possível validar a sessão." }, 502);
  }
  if (!authResponse.ok) return json({ error: "Sessão inválida ou expirada." }, 401);

  let permissionResponse: Response;
  try {
    permissionResponse = await fetch(new URL("/rest/v1/rpc/audit_is_email_admin", baseUrl), {
      method: "POST",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: "{}",
    });
  } catch {
    return json({ error: "Não foi possível validar a permissão de acesso." }, 502);
  }
  if (!permissionResponse.ok) {
    return json({ error: "Não foi possível validar a permissão de acesso." }, 502);
  }
  let isAdmin = false;
  try {
    isAdmin = await permissionResponse.json() === true;
  } catch {
    return json({ error: "Resposta de autorização inválida." }, 502);
  }
  if (!isAdmin) return json({ error: "Acesso restrito a administradores." }, 403);

  let storageResponse: Response;
  try {
    const objectUrl = new URL(
      `/storage/v1/object/${BUCKET}/${OBJECT_PATH}`,
      baseUrl,
    );
    storageResponse = await fetch(objectUrl, {
      method: "GET",
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
  } catch {
    return json({ error: "Não foi possível consultar o modelo." }, 502);
  }

  if (storageResponse.status === 404) return json({ error: "Manifesto v2 ainda não publicado." }, 404);
  if (storageResponse.status === 401 || storageResponse.status === 403) {
    return json({ error: "Usuário sem permissão para ler os modelos." }, 403);
  }
  if (!storageResponse.ok) return json({ error: "Falha ao consultar o Storage privado." }, 502);

  const contentType = storageResponse.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ error: "Tipo de conteúdo do manifesto inválido." }, 502);
  }

  const declaredLength = Number(storageResponse.headers.get("Content-Length") ?? 0);
  if (declaredLength > MAX_MANIFEST_BYTES) return json({ error: "Manifesto excede o limite permitido." }, 502);

  const reader = storageResponse.body?.getReader();
  if (!reader) return json({ error: "Storage retornou resposta vazia." }, 502);

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_MANIFEST_BYTES) {
        await reader.cancel();
        return json({ error: "Manifesto excede o limite permitido." }, 502);
      }
      chunks.push(value);
    }
  } catch {
    return json({ error: "Falha ao ler o manifesto." }, 502);
  } finally {
    reader.releaseLock();
  }

  if (total === 0) return json({ error: "Manifesto vazio." }, 502);
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let manifest: unknown;
  try {
    manifest = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return json({ error: "Manifesto JSON inválido." }, 502);
  }

  try {
    const validated = validateReportTemplateManifest(manifest, "v2");
    return json(validated, 200);
  } catch {
    return json({ error: "Manifesto incompatível com o schema v2." }, 502);
  }
}
