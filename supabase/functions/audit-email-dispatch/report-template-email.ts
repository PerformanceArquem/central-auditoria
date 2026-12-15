import { wrapExecutiveEmailHtml, type ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

export type ReportEmailShellFields = {
  title: string;
  period: string;
  actionPlan?: string;
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

/**
 * Fills the stored email shell using report metadata. REPORT_CONTENT is trusted
 * renderer output; all metadata placeholders are escaped as plain text.
 * Missing action plans stay empty rather than being invented.
 */
export function wrapReportEmailDocument(
  documentHtml: string,
  styles: ReportRendererAdapters["email"],
  shellHtml?: string,
  fields: ReportEmailShellFields = { title: "", period: "", actionPlan: "" },
): string {
  const match = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(documentHtml);
  const fragment = match ? match[1] : documentHtml;
  if (!shellHtml) return wrapExecutiveEmailHtml(fragment, styles);

  const required = ["REPORT_CONTENT", "REPORT_TITLE", "REPORT_PERIOD", "ACTION_PLAN"];
  for (const name of required) {
    const count = (shellHtml.match(new RegExp("\\{\\{" + name + "\\}\\}", "g")) ?? []).length;
    if (count !== 1) throw new Error("Template shell inválido: placeholder " + name + " deve ocorrer exatamente uma vez.");
  }

  let output = shellHtml
    .replace("{{REPORT_TITLE}}", escapeHtml(fields.title))
    .replace("{{REPORT_PERIOD}}", escapeHtml(fields.period))
    .replace("{{ACTION_PLAN}}", escapeHtml(fields.actionPlan ?? ""))
    .replace("{{REPORT_CONTENT}}", fragment);

  if (/\\{\\{[A-Z0-9_]+\\}\\}/.test(output)) {
    throw new Error("Template shell contém placeholders não resolvidos.");
  }
  return output;
}
