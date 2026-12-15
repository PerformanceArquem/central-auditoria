import { wrapReportEmailDocument } from "./report-template-email.ts";
import type { ReportRendererAdapters } from "./report-template-renderer-adapters.ts";

const styles = {} as ReportRendererAdapters["email"];
const shell = "<html><body><h1>{{REPORT_TITLE}}</h1><p>{{REPORT_PERIOD}}</p><section>{{ACTION_PLAN}}</section><main>{{REPORT_CONTENT}}</main></body></html>";

Deno.test("fills all executive email shell placeholders from report metadata", () => {
  const result = wrapReportEmailDocument(
    "<html><body><p>Resumo real</p></body></html>",
    styles,
    shell,
    { title: "Relatório semanal", period: "01/12/2026 a 07/12/2026", actionPlan: "Revisar chamados vencidos" },
  );
  for (const expected of ["Relatório semanal", "01/12/2026 a 07/12/2026", "Revisar chamados vencidos", "<p>Resumo real</p>"]) {
    if (!result.includes(expected)) throw new Error("missing rendered value: " + expected);
  }
  if (/\{\{[A-Z0-9_]+\}\}/.test(result)) throw new Error("unresolved placeholder remains");
});

Deno.test("escapes metadata and leaves an absent action plan empty", () => {
  const result = wrapReportEmailDocument(
    "<body><p>Conteúdo</p></body>",
    styles,
    shell,
    { title: "<img src=x onerror=alert(1)>", period: "Período & fechamento" },
  );
  if (!result.includes("&lt;img src=x onerror=alert(1)&gt;")) throw new Error("title was not HTML escaped");
  if (!result.includes("Período &amp; fechamento")) throw new Error("period was not HTML escaped");
  if (result.includes("{{ACTION_PLAN}}") || result.includes("undefined")) throw new Error("missing action plan was not safely blanked");
});

Deno.test("rejects missing or duplicated required shell placeholders", () => {
  for (const invalid of [
    "<html>{{REPORT_CONTENT}}</html>",
    shell.replace("{{REPORT_TITLE}}", "{{REPORT_TITLE}}{{REPORT_TITLE}}"),
  ]) {
    let rejected = false;
    try { wrapReportEmailDocument("<body>x</body>", styles, invalid, { title: "t", period: "p" }); }
    catch { rejected = true; }
    if (!rejected) throw new Error("invalid shell placeholder contract was accepted");
  }
});

Deno.test("rejects unresolved unknown placeholders", () => {
  let rejected = false;
  try {
    wrapReportEmailDocument("<body>x</body>", styles, shell + "{{UNKNOWN_FIELD}}", {
      title: "t", period: "p", actionPlan: "",
    });
  } catch (error) {
    rejected = String(error).includes("placeholders não resolvidos");
  }
  if (!rejected) throw new Error("unknown placeholder was not rejected");
});
