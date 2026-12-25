import { withReportTemplateTokens } from "./report-template-packet.ts";
import { loadReportTemplateContext } from "./report-template-provider.ts";

const fixture = {
  schemaVersion: 1,
  templateVersion: "v2",
  brand: {
    name: "ARQUEM SISTEMAS",
    colors: { primary: "#17365D", secondary: "#4472C4", accent: "#00A6A6", background: "#FFFFFF", text: "#173453" },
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

async function contextFixture() {
  const fetcher = async (url: string) => url.endsWith("/manifest.json")
    ? new Response(JSON.stringify(fixture), { status: 200, headers: { "content-type": "application/json" } })
    : new Response('<!doctype html><html><body><h1>{{REPORT_TITLE}}</h1><p>{{REPORT_PERIOD}}</p><main>{{REPORT_CONTENT}}</main><footer>{{ACTION_PLAN}}</footer></body></html>', { status: 200, headers: { "content-type": "text/html" } });
  return await loadReportTemplateContext({
    fetcher,
    storageBaseUrl: "https://storage.example.test",
    expectedVersion: "v2",
  });
}

Deno.test("disabled adapter preserves the exact legacy packet reference", async () => {
  const packet = { title: "Relatório", metrics: { count: 7 }, recipients: ["test@example.invalid"] };
  const result = withReportTemplateTokens(packet, await contextFixture(), false);
  if (result !== packet) throw new Error("disabled mode must return the original packet");
  if ("templateTokensV2" in result) throw new Error("disabled mode added v2 tokens");
});

Deno.test("enabled adapter adds only visual tokens and preserves business fields", async () => {
  const packet = { title: "Relatório", metrics: { count: 7 }, recipients: ["test@example.invalid"], from: "2026-12-01" };
  const result = withReportTemplateTokens(packet, await contextFixture(), true);
  if (result === packet) throw new Error("enabled mode must return a shallow copy");
  if (result.title !== packet.title || result.metrics !== packet.metrics ||
      result.recipients !== packet.recipients || result.from !== packet.from)
    throw new Error("adapter changed existing report packet fields");
  if (!("templateTokensV2" in result)) throw new Error("enabled mode did not add tokens");
  if ("templateTokensV2" in packet) throw new Error("adapter mutated the source packet");
});

Deno.test("adapter rejects packets with pre-existing tokens to prevent silent replacement", async () => {
  const packet = { title: "Relatório", templateTokensV2: { unexpected: true } };
  let rejected = false;
  try {
    withReportTemplateTokens(packet, await contextFixture(), true);
  } catch (error) {
    rejected = String(error).includes("already contains");
  }
  if (!rejected) throw new Error("adapter silently replaced existing template tokens");
});
