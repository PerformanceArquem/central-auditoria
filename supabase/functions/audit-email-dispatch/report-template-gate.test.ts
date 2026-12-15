import { resolveReportTemplateContext } from "./report-template-gate.ts";
import type { ReportTemplateContext } from "./report-template-provider.ts";

const context = {
  manifest: {} as ReportTemplateContext["manifest"],
  tokens: {} as ReportTemplateContext["tokens"],
  renderers: {} as ReportTemplateContext["renderers"],
  emailShell: "<html><body>{{REPORT_CONTENT}}</body></html>",
};

Deno.test("flag off preserves legacy mode when caller does not request V2", () => {
  const result = resolveReportTemplateContext({ environmentEnabled: false, hasReportData: true });
  if (result !== null) throw new Error("flag-off mode must not activate V2");
});

Deno.test("flag off rejects an explicit V2 request", () => {
  let rejected = false;
  try {
    resolveReportTemplateContext({
      environmentEnabled: false, hasReportData: true, request: { enabled: true, context },
    });
  } catch (error) {
    rejected = String(error).includes("is false");
  }
  if (!rejected) throw new Error("V2 request must be rejected while server flag is off");
});

Deno.test("flag on fails closed when a report caller has not been integrated", () => {
  let rejected = false;
  try {
    resolveReportTemplateContext({ environmentEnabled: true, hasReportData: true });
  } catch (error) {
    rejected = String(error).includes("caller did not provide");
  }
  if (!rejected) throw new Error("enabled rollout must not silently fall back to legacy");
});

Deno.test("flag on requires a complete validated context", () => {
  let rejected = false;
  try {
    resolveReportTemplateContext({ environmentEnabled: true, hasReportData: true, request: { enabled: true } });
  } catch (error) {
    rejected = String(error).includes("validated template context");
  }
  if (!rejected) throw new Error("missing context must fail closed");
});

Deno.test("flag on accepts an explicitly supplied complete context", () => {
  const result = resolveReportTemplateContext({
    environmentEnabled: true, hasReportData: true, request: { enabled: true, context },
  });
  if (result !== context) throw new Error("gate did not return the validated context");
});
