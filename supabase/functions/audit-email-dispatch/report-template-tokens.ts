import type { ReportTemplateManifest } from "./report-template-manifest.ts";

type PdfLayout = {
  pageSize: string; orientation: string; margins: { top: number; right: number; bottom: number; left: number };
  title: { size: number; weight: string; color: string };
  sectionHeading: { size: number; weight: string; color: string };
  body: { size: number; color: string };
  indicatorCards: { columns: number; gap: number; borderRadius: number; accentTopBorder: boolean; layout: string };
  tables: { headerFill: string; headerText: string; alternateRows: boolean; grid: string };
  footer: { includePageNumber: boolean; includePeriod: boolean; includeConfidentiality: boolean; actionPlanBand: boolean };
  titleColor: string; headingColor: string; bodyColor: string; backgroundColor: string;
  alternateRowColor: string; fontFamily: string; spacingUnit: number;
};
type ExcelLayout = {
  sheetNames: string[];
  title: { fill: string; fontColor: string; fontSize: number };
  sectionHeader: { fill: string; fontColor: string; fontSize: number };
  indicatorCards: { fill: string; accent: string; columns: number };
  tables: { headerFill: string; headerFontColor: string; alternatingRows: boolean; freezeHeader: boolean; autoFilter: boolean };
  numberFormats: { percentage: string; integer: string; decimal: string; date: string };
  charts: { preferred: string[]; showLegend: boolean };
  titleFill: string; headerFill: string; alternateRowFill: string; accentFill: string;
  bodyFontColor: string; fontFamily: string;
};
export type ReportTemplateTokens = {
  brand: { name: string; colors: ReportTemplateManifest["brand"]["colors"]; fontFamily: string; spacingUnit: number };
  cssVariables: Record<string, string>;
  pdf: PdfLayout;
  excel: ExcelLayout;
  email: { maxWidth: number; fontFamily: string; textColor: string; backgroundColor: string; primaryColor: string; accentColor: string; spacingUnit: number };
};

function mixHex(base: string, tint: string, weight: number): string {
  const channel = (offset: number) => {
    const a = parseInt(base.slice(offset, offset + 2), 16);
    const b = parseInt(tint.slice(offset, offset + 2), 16);
    return Math.round(a * (1 - weight) + b * weight).toString(16).padStart(2, "0");
  };
  return ("#" + channel(1) + channel(3) + channel(5)).toUpperCase();
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function str(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}
function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
function resolveColor(value: unknown, colors: Record<string, string>, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value.toUpperCase();
  return colors[value] || fallback;
}

/** Pure mapping from the validated, version-pinned manifest to renderer tokens. */
export function buildReportTemplateTokens(manifest: ReportTemplateManifest): ReportTemplateTokens {
  const { brand, email } = manifest;
  const colors = { ...brand.colors };
  const fontFamily = brand.fontFamily.trim();
  const spacingUnit = brand.spacingUnit;
  const alternateRowColor = mixHex(colors.background, colors.secondary, 0.08);
  const pdf = record(manifest.pdf), excel = record(manifest.excel);
  const pdfMargins = record(pdf.margins), pdfTitle = record(pdf.title);
  const pdfHeading = record(pdf.sectionHeading), pdfBody = record(pdf.body);
  const pdfCards = record(pdf.indicatorCards), pdfTables = record(pdf.tables), pdfFooter = record(pdf.footer);
  const excelTitle = record(excel.title), excelSection = record(excel.sectionHeader);
  const excelCards = record(excel.indicatorCards), excelTables = record(excel.tables);
  const excelFormats = record(excel.numberFormats), excelCharts = record(excel.charts);
  const pdfTokens: PdfLayout = {
    pageSize: str(pdf.pageSize, "A4"), orientation: str(pdf.orientation, "landscape"),
    margins: { top: num(pdfMargins.top, 94), right: num(pdfMargins.right, 26), bottom: num(pdfMargins.bottom, 48), left: num(pdfMargins.left, 26) },
    title: { size: num(pdfTitle.size, 20), weight: str(pdfTitle.weight, "bold"), color: resolveColor(pdfTitle.colorToken, colors, colors.primary) },
    sectionHeading: { size: num(pdfHeading.size, 11), weight: str(pdfHeading.weight, "bold"), color: resolveColor(pdfHeading.colorToken, colors, colors.secondary) },
    body: { size: num(pdfBody.size, 9), color: resolveColor(pdfBody.colorToken, colors, colors.text) },
    indicatorCards: { columns: num(pdfCards.columns, 4), gap: num(pdfCards.gap, 8), borderRadius: num(pdfCards.borderRadius, 6), accentTopBorder: bool(pdfCards.accentTopBorder, true), layout: str(pdfCards.layout, "horizontal") },
    tables: { headerFill: resolveColor(pdfTables.headerFillToken, colors, colors.secondary), headerText: resolveColor(pdfTables.headerText, colors, "#FFFFFF"), alternateRows: bool(pdfTables.alternateRows, true), grid: resolveColor(pdfTables.grid, colors, "#D9E2EC") },
    footer: { includePageNumber: bool(pdfFooter.includePageNumber, true), includePeriod: bool(pdfFooter.includePeriod, true), includeConfidentiality: bool(pdfFooter.includeConfidentiality, true), actionPlanBand: bool(pdfFooter.actionPlanBand, true) },
    titleColor: resolveColor(pdfTitle.colorToken, colors, colors.primary),
    headingColor: resolveColor(pdfHeading.colorToken, colors, colors.secondary),
    bodyColor: resolveColor(pdfBody.colorToken, colors, colors.text),
    backgroundColor: colors.background, alternateRowColor, fontFamily, spacingUnit,
  };
  const excelTokens: ExcelLayout = {
    sheetNames: Array.isArray(excel.sheetNames) ? excel.sheetNames.filter((x): x is string => typeof x === "string") : ["Painel Executivo", "Indicadores", "Dados"],
    title: { fill: resolveColor(excelTitle.fillToken, colors, colors.primary), fontColor: resolveColor(excelTitle.fontColor, colors, "#FFFFFF"), fontSize: num(excelTitle.fontSize, 16) },
    sectionHeader: { fill: resolveColor(excelSection.fillToken, colors, colors.secondary), fontColor: resolveColor(excelSection.fontColor, colors, "#FFFFFF"), fontSize: num(excelSection.fontSize, 11) },
    indicatorCards: { fill: resolveColor(excelCards.fillToken, colors, colors.background), accent: resolveColor(excelCards.accentToken, colors, colors.accent), columns: num(excelCards.columns, 4) },
    tables: { headerFill: resolveColor(excelTables.headerFillToken, colors, colors.secondary), headerFontColor: resolveColor(excelTables.headerFontColor, colors, "#FFFFFF"), alternatingRows: bool(excelTables.alternatingRows, true), freezeHeader: bool(excelTables.freezeHeader, true), autoFilter: bool(excelTables.autoFilter, true) },
    numberFormats: { percentage: str(excelFormats.percentage, "0.0%"), integer: str(excelFormats.integer, "#,##0"), decimal: str(excelFormats.decimal, "#,##0.00"), date: str(excelFormats.date, "dd/mm/yyyy") },
    charts: { preferred: Array.isArray(excelCharts.preferred) ? excelCharts.preferred.filter((x): x is string => typeof x === "string") : ["column", "doughnut", "line"], showLegend: bool(excelCharts.showLegend, true) },
    titleFill: colors.primary, headerFill: colors.secondary, alternateRowFill: alternateRowColor,
    accentFill: colors.accent, bodyFontColor: colors.text, fontFamily,
  };
  return {
    brand: { name: brand.name, colors, fontFamily, spacingUnit },
    cssVariables: {
      "--arquem-color-primary": colors.primary, "--arquem-color-secondary": colors.secondary,
      "--arquem-color-accent": colors.accent, "--arquem-color-background": colors.background,
      "--arquem-color-text": colors.text, "--arquem-font-family": fontFamily,
      "--arquem-spacing-unit": `${spacingUnit}px`,
    },
    pdf: pdfTokens, excel: excelTokens,
    email: { maxWidth: email.maxWidth, fontFamily, textColor: colors.text, backgroundColor: colors.background, primaryColor: colors.primary, accentColor: colors.accent, spacingUnit },
  };
}
