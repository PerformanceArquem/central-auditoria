import { wrapExecutiveEmailHtml, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

/**
 * Converts the legacy full HTML document into the V2 email shell without
 * nesting html/head/body elements. The content fragment remains unchanged.
 */
export function wrapReportEmailDocument(
  documentHtml: string,
  styles: ReportRendererAdapters["email"],
): string {
  const match = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(documentHtml);
  const fragment = match ? match[1] : documentHtml;
  return wrapExecutiveEmailHtml(fragment, styles);
}
