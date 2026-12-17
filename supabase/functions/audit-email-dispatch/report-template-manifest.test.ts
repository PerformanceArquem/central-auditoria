import {
  loadReportTemplateManifest,
  validateReportTemplateManifest,
} from "./report-template-manifest.ts";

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

Deno.test("accepts a valid pinned manifest", () => {
  const parsed = validateReportTemplateManifest(fixture, "v2");
  if (parsed.templateVersion !== "v2") throw new Error("version mismatch");
});

Deno.test("rejects a mismatched version", () => {
  let rejected = false;
  try { validateReportTemplateManifest(fixture, "v3"); } catch { rejected = true; }
  if (!rejected) throw new Error("expected version rejection");
});

Deno.test("rejects unsafe asset paths", () => {
  const bad = structuredClone(fixture);
  bad.assets[0].path = "../secrets.json";
  let rejected = false;
  try { validateReportTemplateManifest(bad, "v2"); } catch { rejected = true; }
  if (!rejected) throw new Error("expected path rejection");
});

Deno.test("loads JSON from a mocked private Storage response", async () => {
  let requested = "";
  const result = await loadReportTemplateManifest({
    storageBaseUrl: "https://example.supabase.co",
    expectedVersion: "v2",
    fetcher: async (url, init) => {
      requested = url;
      if (init?.method !== "GET") throw new Error("unexpected method");
      return new Response(JSON.stringify(fixture), {
        status: 200,
        headers: { "content-type": "application/json", "content-length": String(JSON.stringify(fixture).length) },
      });
    },
  });
  if (result.templateVersion !== "v2") throw new Error("manifest not loaded");
  if (!requested.includes("/storage/v1/object/report-templates/v2/manifest.json"))
    throw new Error("unexpected Storage path");
});

Deno.test("rejects non-JSON Storage responses", async () => {
  let rejected = false;
  try {
    await loadReportTemplateManifest({
      storageBaseUrl: "https://example.supabase.co",
      expectedVersion: "v2",
      fetcher: async () => new Response("nope", { headers: { "content-type": "text/plain" } }),
    });
  } catch { rejected = true; }
  if (!rejected) throw new Error("expected MIME rejection");
});

Deno.test("rejects a shell asset with a non-HTML MIME type", () => {
  const bad = structuredClone(fixture);
  bad.assets[0].contentType = "image/png";
  let rejected = false;
  try { validateReportTemplateManifest(bad, "v2"); } catch { rejected = true; }
  if (!rejected) throw new Error("expected shell MIME rejection");
});

Deno.test("rejects a streamed response larger than the configured limit", async () => {
  let rejected = false;
  try {
    await loadReportTemplateManifest({
      storageBaseUrl: "https://example.supabase.co",
      expectedVersion: "v2",
      maxBytes: 256,
      fetcher: async () => new Response("x".repeat(300), {
        headers: { "content-type": "application/json" },
      }),
    });
  } catch { rejected = true; }
  if (!rejected) throw new Error("expected size rejection");
});


Deno.test("fails closed when private Storage denies access", async () => {
  for (const status of [401, 403, 404]) {
    let rejected = false;
    try {
      await loadReportTemplateManifest({
        storageBaseUrl: "https://example.supabase.co",
        expectedVersion: "v2",
        fetcher: async () => new Response("denied", { status }),
      });
    } catch (error) {
      rejected = String(error).includes(`HTTP ${status}`);
    }
    if (!rejected) throw new Error(`expected Storage HTTP ${status} to block template loading`);
  }
});

Deno.test("rejects malformed JSON returned by Storage", async () => {
  let rejected = false;
  try {
    await loadReportTemplateManifest({
      storageBaseUrl: "https://example.supabase.co",
      expectedVersion: "v2",
      fetcher: async () => new Response("{not-json", {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    });
  } catch (error) {
    rejected = String(error).includes("JSON malformado");
  }
  if (!rejected) throw new Error("malformed Storage JSON must fail closed");
});
