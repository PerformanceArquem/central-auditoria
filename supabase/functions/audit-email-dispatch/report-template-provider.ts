import { loadReportTemplateManifest, type ManifestFetch, type ReportTemplateManifest } from "./report-template-manifest.ts";
import { buildReportTemplateTokens, type ReportTemplateTokens } from "./report-template-tokens.ts";
import { buildReportRendererAdapters, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

export type ReportTemplateContext = {
  manifest: ReportTemplateManifest;
  tokens: ReportTemplateTokens;
  renderers: ReportRendererAdapters;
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
}): Promise<ReportTemplateContext> {
  const manifest = await loadReportTemplateManifest(options);
  const tokens = buildReportTemplateTokens(manifest);
  const renderers = buildReportRendererAdapters(tokens);
  return { manifest, tokens, renderers };
}
