export const REPORT_TEMPLATE_SCHEMA_VERSION = 1;
export const DEFAULT_REPORT_TEMPLATE_BUCKET = "report-templates";
export const DEFAULT_REPORT_TEMPLATE_MAX_BYTES = 64 * 1024;

export type ReportTemplateManifest = {
  schemaVersion: 1;
  templateVersion: string;
  brand: {
    name: string;
    colors: { primary: string; secondary: string; accent: string; background: string; text: string };
    fontFamily: string;
    spacingUnit: number;
  };
  pdf: Record<string, unknown>;
  excel: Record<string, unknown>;
  email: { maxWidth: number; shellPath: string };
  assets: Array<{ path: string; contentType: string }>;
};

export type ManifestFetch = (url: string, init?: RequestInit) => Promise<Response>;

const fail = (message: string): never => { throw new Error(`Template manifest: ${message}`); };
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const boundedString = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;
const hexColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
const safeBucketName = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(value);
const safeObjectPath = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 180 &&
  /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(value) &&
  !value.startsWith("/") && !value.includes("..") && !value.includes("//");

export function validateReportTemplateManifest(
  value: unknown,
  expectedVersion: string,
): ReportTemplateManifest {
  if (!isRecord(value)) fail("JSON raiz deve ser um objeto.");
  const root = value as Record<string, unknown>;
  if (root.schemaVersion !== REPORT_TEMPLATE_SCHEMA_VERSION) fail("schemaVersion não suportada.");
  if (!boundedString(root.templateVersion, 40) || root.templateVersion !== expectedVersion)
    fail("templateVersion diferente da versão solicitada.");

  if (!isRecord(root.brand)) fail("bloco brand inválido.");
  const brand = root.brand as Record<string, unknown>;
  if (!boundedString(brand.name, 80) || !boundedString(brand.fontFamily, 100) ||
      typeof brand.spacingUnit !== "number" || !Number.isFinite(brand.spacingUnit) ||
      brand.spacingUnit < 1 || brand.spacingUnit > 32)
    fail("bloco brand inválido.");
  const colors = brand.colors;
  if (!isRecord(colors) || !["primary", "secondary", "accent", "background", "text"]
    .every((key) => hexColor(colors[key]))) fail("paleta de cores inválida.");

  if (!isRecord(root.pdf) || !isRecord(root.excel)) fail("blocos pdf e excel são obrigatórios.");
  if (!isRecord(root.email)) fail("bloco email inválido.");
  const email = root.email as Record<string, unknown>;
  if (!Number.isInteger(email.maxWidth) || Number(email.maxWidth) < 480 ||
      Number(email.maxWidth) > 900 || !safeObjectPath(email.shellPath))
    fail("bloco email inválido.");

  if (!Array.isArray(root.assets) || root.assets.length > 30) fail("lista assets inválida.");
  const assets = root.assets as unknown[];
  const shellPath = email.shellPath as string;
  const seen = new Set<string>();
  for (const candidate of assets) {
    if (!isRecord(candidate)) fail("ativo inválido.");
    const asset = candidate as Record<string, unknown>;
    if (!safeObjectPath(asset.path) ||
        !["image/png", "image/jpeg", "image/svg+xml", "text/html", "text/css"].includes(String(asset.contentType)))
      fail("ativo inválido.");
    const assetPath = asset.path as string;
    if (seen.has(assetPath)) fail("caminho de ativo duplicado.");
    seen.add(assetPath);
  }
  if (!seen.has(shellPath)) fail("shell do e-mail deve constar em assets.");
  const shell = assets.find((candidate) => isRecord(candidate) && candidate.path === shellPath);
  if (!isRecord(shell) || shell.contentType !== "text/html")
    fail("shell do e-mail deve usar MIME type text/html.");
  return value as ReportTemplateManifest;
}
/**
 * Loads a version-pinned manifest from a private Storage bucket.
 * The caller must provide a server-side authenticated fetcher; this module
 * deliberately knows nothing about service-role keys or Supabase credentials.
 */
export async function loadReportTemplateManifest(options: {
  fetcher: ManifestFetch;
  storageBaseUrl: string;
  bucket?: string;
  objectPath?: string;
  expectedVersion: string;
  maxBytes?: number;
}): Promise<ReportTemplateManifest> {
  const bucket = options.bucket ?? DEFAULT_REPORT_TEMPLATE_BUCKET;
  const objectPath = options.objectPath ?? `v2/manifest.json`;
  const maxBytes = options.maxBytes ?? DEFAULT_REPORT_TEMPLATE_MAX_BYTES;
  if (!/^https:\/\/[^\s]+$/.test(options.storageBaseUrl)) fail("storageBaseUrl deve usar HTTPS.");
  if (!safeObjectPath(objectPath) || !safeBucketName(bucket)) fail("bucket ou caminho inválido.");
  if (!Number.isInteger(maxBytes) || maxBytes < 256 || maxBytes > DEFAULT_REPORT_TEMPLATE_MAX_BYTES)
    fail("limite de tamanho inválido.");
  const url = `${options.storageBaseUrl.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath.split("/").map(encodeURIComponent).join("/")}`;
  const response = await options.fetcher(url, { method: "GET", headers: { Accept: "application/json" } });
  if (!response.ok) fail(`Storage respondeu HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) fail("MIME type não é application/json.");
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > maxBytes) fail("manifesto excede o tamanho máximo.");
  const body = response.body;
  if (!body) fail("resposta Storage sem corpo.");
  const reader = body!.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        fail("manifesto excede o tamanho máximo.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) fail("tamanho do manifesto inválido.");
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { fail("JSON malformado."); }
  return validateReportTemplateManifest(parsed, options.expectedVersion);
}
