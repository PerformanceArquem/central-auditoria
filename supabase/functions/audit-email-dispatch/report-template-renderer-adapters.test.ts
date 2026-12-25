import { buildReportTemplateTokens } from "./report-template-tokens.ts";
import { validateReportTemplateManifest } from "./report-template-manifest.ts";
import { buildReportRendererAdapters, wrapExecutiveEmailHtml } from "./report-template-renderer-adapters.ts";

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

Deno.test("adapts the same v2 identity tokens to PDF and Excel renderer contracts", () => {
  const manifest = validateReportTemplateManifest(manifestFixture, "v2");
  const adapters = buildReportRendererAdapters(buildReportTemplateTokens(manifest));
  if (adapters.pdf.titleColor !== "#17365D" || adapters.pdf.headingColor !== "#4472C4")
    throw new Error("PDF renderer contract did not receive v2 colors");
  if (adapters.pdf.alternateRowColor !== "#F0F4FA" ||
      adapters.excel.alternateRowFill !== "#F0F4FA")
    throw new Error("alternating row tint did not reach renderer contracts");
  if (adapters.excel.titleFill !== "#17365D" || adapters.excel.headerFill !== "#4472C4" ||
      adapters.excel.accentFill !== "#00A6A6")
    throw new Error("Excel renderer contract did not receive v2 fills");
  if (adapters.pdf.fontFamily !== adapters.excel.fontFamily ||
      adapters.pdf.spacingUnit !== 8)
    throw new Error("PDF/Excel typography or spacing diverged");
});

Deno.test("builds an email-safe shell with the shared palette, width and spacing", () => {
  const manifest = validateReportTemplateManifest(manifestFixture, "v2");
  const styles = buildReportRendererAdapters(buildReportTemplateTokens(manifest)).email;
  const html = wrapExecutiveEmailHtml('<h2>Resumo executivo</h2><p>Conteúdo de teste</p>', styles);
  for (const expected of ["max-width:700px", "#17365D", "#00A6A6", "padding:8px",
    "Arial, sans-serif", "Resumo executivo", "lang=\"pt-BR\""]) {
    if (!html.includes(expected)) throw new Error("Email shell missing " + expected);
  }
});

Deno.test("email shell bounds width and rejects unsafe style values", () => {
  const html = wrapExecutiveEmailHtml("Conteúdo", {
    maxWidth: 1200, fontFamily: 'Arial; background:url(javascript:alert(1))',
    textColor: "red", backgroundColor: "url(javascript:alert(1))",
    primaryColor: "red", accentColor: "red", spacingUnit: 99,
  });
  if (!html.includes("max-width:900px") || !html.includes("padding:32px") ||
      html.includes("<script>") || html.includes("javascript:") ||
      !html.includes("#173453") || !html.includes("#17365D"))
    throw new Error("unsafe email style values were not constrained");
});


Deno.test("passes complete PDF and Excel layout through renderer adapters", () => {
  const manifest = validateReportTemplateManifest(manifestFixture, "v2");
  const adapters = buildReportRendererAdapters(buildReportTemplateTokens(manifest));
  if (adapters.pdf.orientation !== "landscape" || adapters.pdf.margins.top !== 94 ||
      adapters.pdf.indicatorCards.columns !== 4 || adapters.pdf.tables.grid !== "#D9E2EC" ||
      !adapters.pdf.footer.includePageNumber)
    throw new Error("PDF layout configuration was not propagated");
  if (adapters.excel.sheetNames.join("|") !== "Painel Executivo|Indicadores|Dados" ||
      adapters.excel.numberFormats.date !== "dd/mm/yyyy" ||
      adapters.excel.charts.preferred.join("|") !== "column|doughnut|line" ||
      !adapters.excel.charts.showLegend)
    throw new Error("Excel layout configuration was not propagated");
});
