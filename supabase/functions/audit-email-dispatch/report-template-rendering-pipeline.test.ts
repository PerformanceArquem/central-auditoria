import { loadReportTemplateContext } from "./report-template-provider.ts";
import { withReportTemplateTokens } from "./report-template-packet.ts";
import type { ReportTemplateTokens } from "./report-template-tokens.ts";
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
  pdf: { titleSize: 18 },
  excel: { headerBold: true },
  email: { maxWidth: 700, shellPath: "v2/email/executive-shell.html" },
  assets: [{ path: "v2/email/executive-shell.html", contentType: "text/html" }],
};

async function loadContext() {
  return await loadReportTemplateContext({
    fetcher: async () => new Response(JSON.stringify(manifestFixture), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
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
