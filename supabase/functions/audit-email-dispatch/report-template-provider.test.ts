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
  pdf: {},
  excel: {},
  email: { maxWidth: 700, shellPath: "v2/email/executive-shell.html" },
  assets: [{ path: "v2/email/executive-shell.html", contentType: "text/html" }],
};

Deno.test("composes manifest, shared tokens and renderer adapters through injected mock fetch", async () => {
  let requested = "";
  const fetcher = async (url: string) => {
    requested = url;
    return new Response(JSON.stringify(fixture), {
      status: 200,
      headers: { "content-type": "application/json", "content-length": String(JSON.stringify(fixture).length) },
    });
  };
  const context = await loadReportTemplateContext({
    fetcher,
    storageBaseUrl: "https://storage.example.test",
    expectedVersion: "v2",
  });
  if (!requested.includes("/storage/v1/object/report-templates/v2/manifest.json"))
    throw new Error("provider did not request the version-pinned manifest");
  if (context.tokens.brand.name !== "ARQUEM SISTEMAS" ||
      context.renderers.pdf.titleColor !== "#17365D" ||
      context.renderers.excel.headerFill !== "#4472C4" ||
      context.renderers.email.maxWidth !== 700)
    throw new Error("provider did not compose consistent renderer styles");
});

Deno.test("provider rejects a manifest version mismatch before returning renderer context", async () => {
  const fetcher = async () => new Response(JSON.stringify({ ...fixture, templateVersion: "v3" }), {
    status: 200, headers: { "content-type": "application/json" },
  });
  let rejected = false;
  try {
    await loadReportTemplateContext({
      fetcher,
      storageBaseUrl: "https://storage.example.test",
      expectedVersion: "v2",
    });
  } catch (error) {
    rejected = String(error).includes("templateVersion");
  }
  if (!rejected) throw new Error("provider accepted an unexpected template version");
});
