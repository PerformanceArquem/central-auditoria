import { loadReportTemplateManifest, type ManifestFetch, type ReportTemplateManifest } from "./report-template-manifest.ts";
import { buildReportTemplateTokens, type ReportTemplateTokens } from "./report-template-tokens.ts";
import { buildReportRendererAdapters, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

export type ReportTemplateContext = {
  manifest: ReportTemplateManifest;
  tokens: ReportTemplateTokens;
  renderers: ReportRendererAdapters;
  emailShell: string;
};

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
  const bucket = options.bucket ?? "report-templates";
  const assetUrl = options.storageBaseUrl.replace(/\/$/, "") + "/storage/v1/object/" +
    encodeURIComponent(bucket) + "/" + assetPath.split("/").map(encodeURIComponent).join("/");
  const assetResponse = await options.fetcher(assetUrl, { method: "GET", headers: { Accept: "text/html" } });
  if (!assetResponse.ok) throw new Error("Template shell: Storage respondeu HTTP " + assetResponse.status + ".");
  const contentType = assetResponse.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html")) throw new Error("Template shell: MIME type deve ser text/html.");
  const maxAssetBytes = options.maxAssetBytes ?? 128 * 1024;
  if (!Number.isInteger(maxAssetBytes) || maxAssetBytes < 1 || maxAssetBytes > 512 * 1024)
    throw new Error("Template shell: limite de tamanho inválido.");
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
  const emailShell = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const requiredPlaceholders = ["REPORT_CONTENT", "REPORT_TITLE", "REPORT_PERIOD", "ACTION_PLAN"];
  const hasInvalidPlaceholders = requiredPlaceholders.some((name) =>
    (emailShell.match(new RegExp("\\\\{\\\\{" + name + "\\\\}\\\\}", "g")) ?? []).length !== 1
  );
  if (hasInvalidPlaceholders ||
      /<\\s*(script|iframe|object|embed)\\b|\\son\\w+\\s*=|javascript:/i.test(emailShell)) {
    throw new Error("Template shell: HTML inseguro ou placeholders obrigatórios ausentes/duplicados.");
  }
  const tokens = buildReportTemplateTokens(manifest);
  const renderers = buildReportRendererAdapters(tokens);
  return { manifest, tokens, renderers, emailShell };
}
