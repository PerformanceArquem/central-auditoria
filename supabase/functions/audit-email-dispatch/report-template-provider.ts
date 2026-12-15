import { loadReportTemplateManifest, type ManifestFetch, type ReportTemplateManifest } from "./report-template-manifest.ts";
import { buildReportTemplateTokens, type ReportTemplateTokens } from "./report-template-tokens.ts";
import { buildReportRendererAdapters, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

export type ReportTemplateContext = {
  manifest: ReportTemplateManifest;
  tokens: ReportTemplateTokens;
  renderers: ReportRendererAdapters;
  emailShell: string;
};

/**
 * Server-side composition seam for report generation.
 * The caller supplies its authenticated fetcher; tests inject a mock fetcher.
 * This module does not read environment variables, hold credentials, call
 * Google APIs, send email, or mutate report/business data.
 */
export async function loadReportTemplateContext(options: {
  fetcher: ManifestFetch;
  storageBaseUrl: string;
  bucket?: string;
  objectPath?: string;
  expectedVersion: string;
  maxBytes?: number;
  maxAssetBytes?: number;
}): Promise<ReportTemplateContext> {
  const manifest = await loadReportTemplateManifest(options);
  const assetPath = manifest.email.shellPath;
  const assetUrl = `${options.storageBaseUrl.replace(/\\/$/, "")}/storage/v1/object/${encodeURIComponent(options.bucket ?? "report-templates")}/${assetPath.split("/").map(encodeURIComponent).join("/")}`;
  const assetResponse = await options.fetcher(assetUrl, { method: "GET", headers: { Accept: "text/html" } });
  if (!assetResponse.ok) throw new Error(`Template shell: Storage respondeu HTTP ${assetResponse.status}.`);
  const contentType = assetResponse.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html")) throw new Error("Template shell: MIME type deve ser text/html.");
  const maxAssetBytes = options.maxAssetBytes ?? 128 * 1024;
  const declaredLength = Number(assetResponse.headers.get("content-length") ?? 0);
  if (declaredLength > maxAssetBytes) throw new Error("Template shell: ativo excede o tamanho máximo.");
  const reader = assetResponse.body?.getReader();
  if (!reader) throw new Error("Template shell: Storage retornou resposta vazia.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxAssetBytes) {
        await reader.cancel();
        throw new Error("Template shell: ativo excede o tamanho máximo.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!total) throw new Error("Template shell: arquivo vazio.");
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const emailShell = new TextDecoder().decode(bytes);
  if ((emailShell.match(/\\{\\{REPORT_CONTENT\\}\\}/g) ?? []).length !== 1 ||
      /<\\s*(script|iframe|object|embed)\\b|\\son\\w+\\s*=|javascript:/i.test(emailShell)) {
    throw new Error("Template shell: HTML inseguro ou placeholder REPORT_CONTENT ausente/duplicado.");
  }
  const tokens = buildReportTemplateTokens(manifest);
  const renderers = buildReportRendererAdapters(tokens);
  return { manifest, tokens, renderers, emailShell };
}
