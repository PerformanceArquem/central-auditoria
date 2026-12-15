import { wrapExecutiveEmailHtml, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

/**
 * Uses the version-pinned HTML shell fetched from private Storage. The shell
 * must contain exactly one {{REPORT_CONTENT}} marker; content is inserted only
 * at that marker and the asset is never interpreted as a URL or script.
 */
export function wrapReportEmailDocument(
  documentHtml: string,
  styles: ReportRendererAdapters["email"],
  shellHtml?: string,
): string {
  const match = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(documentHtml);
  const fragment = match ? match[1] : documentHtml;
  if (!shellHtml) return wrapExecutiveEmailHtml(fragment, styles);
  if ((shellHtml.match(/\\{\\{REPORT_CONTENT\\}\\}/g) ?? []).length !== 1) {
    throw new Error("Template shell inválido: placeholder REPORT_CONTENT deve ocorrer exatamente uma vez.");
  }
  return shellHtml.replace("{{REPORT_CONTENT}}", fragment);
}
