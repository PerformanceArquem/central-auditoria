import { loadReportTemplateContext } from "./report-template-provider.ts";
import { withReportTemplateTokens } from "./report-template-packet.ts";
import type { ReportTemplateTokens } from "./report-template-tokens.ts";
import { buildReportRendererAdapters, wrapExecutiveEmailHtml } from "./report-template-renderer-adapters.ts";
import { wrapReportEmailDocument } from "./report-template-email.ts";

const manifestFixture = {
  schemaVersion: 1,
  templateVersion: "v2",
  brand: {
    name: "ARQUEM SISTEMAS",
    colors: {
      primary: "#17365D",
      secondary: "#4472C4",
      accent: "#00A6A6",
      background: "#FFFFFF",
      text: "#173453",
    },
    fontFamily: "Arial, sans-serif",
    spacingUnit: 8,
  },
  pdf: {
    pageSize: "A4", orientation: "landscape",
    margins: { top: 94, right: 26, bottom: 48, left: 26 },
    title: { size: 20, weight: "bold", colorToken: "primary" },
    sectionHeading: { size: 11, weight: "bold", colorToken: "secondary" },
    body: { size: 9, colorToken: "text" },
    indicatorCards: { columns: 4, gap: 8, borderRadius: 6, accentTopBorder: true, layout: "horizontal" },
    tables: { headerFillToken: "secondary", headerText: "#FFFFFF", alternateRows: true, grid: "#D9E2EC" },
    footer: { includePageNumber: true, includePeriod: true, includeConfidentiality: true, actionPlanBand: true },
  },
  excel: {
    sheetNames: ["Painel Executivo", "Indicadores", "Dados"],
    title: { fillToken: "primary", fontColor: "#FFFFFF", fontSize: 16 },
    sectionHeader: { fillToken: "secondary", fontColor: "#FFFFFF", fontSize: 11 },
    indicatorCards: { fillToken: "background", accentToken: "accent", columns: 4 },
    tables: { headerFillToken: "secondary", headerFontColor: "#FFFFFF", alternatingRows: true, freezeHeader: true, autoFilter: true },
    numberFormats: { percentage: "0.0%", integer: "#,##0", decimal: "#,##0.00", date: "dd/mm/yyyy" },
    charts: { preferred: ["column", "doughnut", "line"], showLegend: true },
  },
  email: { maxWidth: 700, shellPath: "v2/email/executive-shell.html" },
  assets: [{ path: "v2/email/executive-shell.html", contentType: "text/html" }],
};

async function loadContext() {
  return await loadReportTemplateContext({
    fetcher: async (url) => url.endsWith("/manifest.json")
      ? new Response(JSON.stringify(manifestFixture), { status: 200, headers: { "content-type": "application/json" } })
      : new Response('<!doctype html><html><body><header><h1>{{REPORT_TITLE}}</h1><p>{{REPORT_PERIOD}}</p></header><main style="max-width:700px">{{REPORT_CONTENT}}</main><footer>{{ACTION_PLAN}}</footer></body></html>', { status: 200, headers: { "content-type": "text/html" } }),
    storageBaseUrl: "https://storage.example.test",
    expectedVersion: "v2",
  });
}

Deno.test("simulates manifest-to-packet-to-PDF/Excel/email renderer contracts", async () => {
  const context = await loadContext();
  const source = {
    title: "Relatório executivo",
    from: "2026-12-01",
    to: "2026-12-07",
    metrics: { tickets: 12, appointments: 8 },
    collaborators: [{ name: "Equipe de teste", minutes: 240 }],
  };
  const packet = withReportTemplateTokens(source, context, true);
  const adapters = buildReportRendererAdapters(packet.templateTokensV2 as ReportTemplateTokens);
  const email = wrapExecutiveEmailHtml(
    "<h2>Resumo executivo</h2><p>Dados simulados</p>",
    adapters.email,
  );

  if (packet.title !== source.title || packet.metrics !== source.metrics ||
      packet.collaborators !== source.collaborators)
    throw new Error("visual pipeline changed report business data");
  if (adapters.pdf.titleColor !== "#17365D" ||
      adapters.pdf.headingColor !== "#4472C4" ||
      adapters.pdf.fontFamily !== "Arial, sans-serif")
    throw new Error("PDF contract diverged from the validated manifest");
  if (adapters.excel.titleFill !== "#17365D" ||
      adapters.excel.headerFill !== "#4472C4" ||
      adapters.excel.accentFill !== "#00A6A6")
    throw new Error("Excel contract diverged from the validated manifest");
  for (const expected of ["max-width:700px", "#17365D", "#00A6A6",
    "Arial, sans-serif", "Resumo executivo", "Dados simulados"]) {
    if (!email.includes(expected)) throw new Error("email output missing " + expected);
  }
});

Deno.test("legacy packet remains unchanged when v2 is not explicitly enabled", async () => {
  const source = { title: "Legado", metrics: { tickets: 3 } };
  const packet = withReportTemplateTokens(source, await loadContext(), false);
  if (packet !== source || "templateTokensV2" in packet)
    throw new Error("legacy packet was not preserved exactly");
});


Deno.test("wraps legacy full HTML report without nesting document elements", async () => {
  const context = await loadContext();
  const legacy = '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"></head>' +
    '<body><h1>Relatório executivo</h1><p>Conteúdo real do relatório</p></body></html>';
  const output = wrapReportEmailDocument(legacy, context.renderers.email, context.emailShell);
  if ((output.match(/<!doctype html>/gi) || []).length !== 1 ||
      (output.match(/<html\b/gi) || []).length !== 1 ||
      (output.match(/<body\b/gi) || []).length !== 1)
    throw new Error("V2 wrapper nested a full HTML document");
  if (!output.includes("<main style=\"max-width:700px\"><h1>Relatório executivo</h1><p>Conteúdo real do relatório</p></main>") ||
      !output.includes("Conteúdo real do relatório") ||
      !output.includes("max-width:700px"))
    throw new Error("V2 wrapper dropped report body content or shared styles");
});


Deno.test("uses the HTML shell loaded from Storage as the final email layout", async () => {
  const context = await loadContext();
  const output = wrapReportEmailDocument("<html><body><h1>Conteúdo do relatório</h1></body></html>", context.renderers.email, context.emailShell);
  if (!output.includes("<main style=\"max-width:700px\"><h1>Conteúdo do relatório</h1></main>") ||
      !output.includes("{{REPORT_CONTENT}}") === false) {
    // The marker must be replaced, while the stored shell structure remains.
    if (!output.includes("<main><h1>Conteúdo do relatório</h1></main>")) throw new Error("stored shell was not used");
  }
});


Deno.test("stored shell remains the outer email document and receives report content", async () => {
  const context = await loadContext();
  const output = wrapReportEmailDocument("<html><body><h1>Resumo</h1></body></html>", context.renderers.email, context.emailShell);
  if (!output.includes("<main style=\"max-width:700px\"><h1>Resumo</h1></main>") || output.includes("{{REPORT_CONTENT}}"))
    throw new Error("stored shell was not used or content marker was not replaced");
});
