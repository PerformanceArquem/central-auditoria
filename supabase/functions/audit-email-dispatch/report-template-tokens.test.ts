import { buildReportTemplateTokens } from "./report-template-tokens.ts";
import { validateReportTemplateManifest } from "./report-template-manifest.ts";

const fixture = {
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
    fontFamily: " Arial, sans-serif ",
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

Deno.test("maps one brand palette consistently to PDF, Excel and email", () => {
  const manifest = validateReportTemplateManifest(fixture, "v2");
  const tokens = buildReportTemplateTokens(manifest);
  if (tokens.pdf.titleColor !== fixture.brand.colors.primary) throw new Error("PDF primary color mismatch");
  if (tokens.excel.titleFill !== fixture.brand.colors.primary) throw new Error("Excel primary color mismatch");
  if (tokens.pdf.alternateRowColor !== "#F0F4FA" ||
      tokens.excel.alternateRowFill !== "#F0F4FA")
    throw new Error("alternating row tint should be derived from the manifest palette");
  if (tokens.email.primaryColor !== fixture.brand.colors.primary) throw new Error("Email primary color mismatch");
  if (tokens.pdf.bodyColor !== fixture.brand.colors.text ||
      tokens.excel.bodyFontColor !== fixture.brand.colors.text ||
      tokens.email.textColor !== fixture.brand.colors.text)
    throw new Error("body text color mismatch");
});

Deno.test("normalizes font whitespace and exposes spacing and email width", () => {
  const manifest = validateReportTemplateManifest(fixture, "v2");
  const tokens = buildReportTemplateTokens(manifest);
  if (tokens.brand.fontFamily !== "Arial, sans-serif") throw new Error("font family not normalized");
  if (tokens.email.maxWidth !== 700 || tokens.pdf.spacingUnit !== 8) throw new Error("layout token mismatch");
  if (tokens.cssVariables["--arquem-spacing-unit"] !== "8px") throw new Error("CSS spacing mismatch");
});

Deno.test("does not mutate the validated manifest", () => {
  const input = structuredClone(fixture);
  const before = JSON.stringify(input);
  buildReportTemplateTokens(validateReportTemplateManifest(input, "v2"));
  if (JSON.stringify(input) !== before) throw new Error("manifest was mutated");
});
