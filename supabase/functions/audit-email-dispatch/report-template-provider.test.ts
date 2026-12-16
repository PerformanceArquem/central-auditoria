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
  }, excel: {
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
const shell = "<!doctype html><html><body><h1>{{REPORT_TITLE}}</h1><p>{{REPORT_PERIOD}}</p><main>{{REPORT_CONTENT}}</main><footer>{{ACTION_PLAN}}</footer></body></html>";
function mockFetcher(shellBody = shell, shellType = "text/html") {
  const requested: string[] = [];
  const fetcher = async (url: string) => {
    requested.push(url);
    if (url.endsWith("/manifest.json")) return new Response(JSON.stringify(fixture), {
      status: 200, headers: { "content-type": "application/json" },
    });
    return new Response(shellBody, { status: 200, headers: { "content-type": shellType } });
  };
  return { fetcher, requested };
}

Deno.test("loads manifest and declared email shell asset from private Storage", async () => {
  const mock = mockFetcher();
  const context = await loadReportTemplateContext({
    fetcher: mock.fetcher, storageBaseUrl: "https://storage.example.test/", expectedVersion: "v2",
  });
  if (!mock.requested.some((url) => url.endsWith("/v2/manifest.json")) ||
      !mock.requested.some((url) => url.endsWith("/v2/email/executive-shell.html")))
    throw new Error("provider did not fetch manifest and declared shell");
  if (context.emailShell !== shell) throw new Error("provider did not preserve stored shell");
  if (context.tokens.brand.name !== "ARQUEM SISTEMAS" ||
      context.renderers.pdf.titleColor !== "#17365D" ||
      context.renderers.excel.headerFill !== "#4472C4" ||
      context.renderers.email.maxWidth !== 700)
    throw new Error("provider did not compose shared renderer styles");
});

Deno.test("rejects a manifest version mismatch", async () => {
  const fetcher = async () => new Response(JSON.stringify({ ...fixture, templateVersion: "v3" }), {
    status: 200, headers: { "content-type": "application/json" },
  });
  let rejected = false;
  try { await loadReportTemplateContext({ fetcher, storageBaseUrl: "https://storage.example.test", expectedVersion: "v2" }); }
  catch (error) { rejected = String(error).includes("templateVersion"); }
  if (!rejected) throw new Error("provider accepted unexpected manifest version");
});

Deno.test("rejects unsafe shell markup and missing or duplicate required placeholders", async () => {
  const invalidShells = [
    "<html><script>alert(1)</script></html>",
    "<html>{{REPORT_TITLE}}<main>{{REPORT_CONTENT}}</main><footer>{{ACTION_PLAN}}</footer></html>",
    shell.replace("{{REPORT_CONTENT}}", "{{REPORT_CONTENT}}{{REPORT_CONTENT}}"),
    shell.replace("{{ACTION_PLAN}}", ""),
  ];
  for (const body of invalidShells) {
    const mock = mockFetcher(body);
    let rejected = false;
    try { await loadReportTemplateContext({ fetcher: mock.fetcher, storageBaseUrl: "https://storage.example.test", expectedVersion: "v2" }); }
    catch (error) { rejected = String(error).includes("HTML inseguro"); }
    if (!rejected) throw new Error("unsafe or invalid shell was accepted");
  }
});

Deno.test("rejects shell asset with wrong MIME type", async () => {
  const mock = mockFetcher(shell, "text/plain");
  let rejected = false;
  try { await loadReportTemplateContext({ fetcher: mock.fetcher, storageBaseUrl: "https://storage.example.test", expectedVersion: "v2" }); }
  catch (error) { rejected = String(error).includes("MIME type"); }
  if (!rejected) throw new Error("non-HTML shell was accepted");
});

Deno.test("rejects shell asset larger than the configured limit", async () => {
  const mock = mockFetcher("x".repeat(300));
  let rejected = false;
  try { await loadReportTemplateContext({ fetcher: mock.fetcher, storageBaseUrl: "https://storage.example.test", expectedVersion: "v2", maxAssetBytes: 256 }); }
  catch (error) { rejected = String(error).includes("tamanho máximo"); }
  if (!rejected) throw new Error("oversized shell was accepted");
});
