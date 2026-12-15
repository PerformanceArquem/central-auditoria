const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const bridgeSource = fs.readFileSync("apps-script/arquem-relatorios-template-v2.gs", "utf8");
const rendererSource = fs.readFileSync("apps-script/arquem-relatorios-anexos.gs", "utf8");
const context = {};
vm.createContext(context);
vm.runInContext(bridgeSource, context, { filename: "arquem-relatorios-template-v2.gs" });

test("Apps Script bridge maps shared v2 tokens into PDF, Excel and email styles", () => {
  const styles = context.arquemReportTemplateStylesV2_({
    templateTokensV2: {
      pdf: { titleColor: "#17365D", headingColor: "#4472C4", bodyColor: "#173453",
        backgroundColor: "#FFFFFF", fontFamily: "Arial, sans-serif", spacingUnit: 8 },
      excel: { titleFill: "#17365D", headerFill: "#4472C4", accentFill: "#00A6A6",
        bodyFontColor: "#173453", fontFamily: "Arial, sans-serif" },
      email: { maxWidth: 700, fontFamily: "Arial, sans-serif", textColor: "#173453",
        backgroundColor: "#FFFFFF", primaryColor: "#17365D", accentColor: "#00A6A6", spacingUnit: 8 }
    }
  });
  assert.equal(styles.pdf.titleColor, "#17365D");
  assert.equal(styles.excel.headerFill, "#4472C4");
  assert.equal(styles.email.primaryColor, "#17365D");
  assert.equal(styles.email.maxWidth, 700);
});

test("bridge preserves legacy mode when v2 tokens are absent", () => {
  assert.equal(context.arquemReportTemplateStylesV2_({ title: "legacy" }), null);
  assert.equal(context.arquemReportTemplateStylesV2_(null), null);
});

test("bridge bounds dimensions and rejects unsafe CSS values", () => {
  const styles = context.arquemReportTemplateStylesV2_({
    templateTokensV2: {
      pdf: { titleColor: "red", fontFamily: "Arial; background:url(javascript:alert(1))", spacingUnit: 500 },
      excel: { titleFill: "url(javascript:alert(1))", fontFamily: "<script>" },
      email: { maxWidth: 2000, fontFamily: "Arial; background:url(javascript:alert(1))",
        textColor: "red", backgroundColor: "url(javascript:alert(1))",
        primaryColor: "red", accentColor: "red", spacingUnit: -9 }
    }
  });
  assert.equal(styles.pdf.titleColor, "#082B55");
  assert.equal(styles.pdf.spacingUnit, 32);
  assert.equal(styles.excel.titleFill, "#082B55");
  assert.equal(styles.email.maxWidth, 900);
  assert.equal(styles.email.fontFamily, "Arial backgroundurljavascriptalert1");
  assert.equal(styles.email.textColor, "#26384A");
  assert.equal(styles.email.spacingUnit, 1);
});

test("the existing PDF, Excel and email renderers consume optional v2 style adapters", () => {
  for (const functionName of [
    "arquemAddExecutivePdfOverview_",
    "arquemAddExecutiveExcelDashboard_",
    "arquemEmailHtmlExecutivo_"
  ]) {
    const start = rendererSource.indexOf("function " + functionName + "(");
    assert.notEqual(start, -1, functionName + " is missing");
    const next = rendererSource.indexOf("\nfunction ", start + 10);
    const body = rendererSource.slice(start, next < 0 ? rendererSource.length : next);
    assert.match(body, /arquemReportTemplateStylesV2_\(/, functionName + " does not read v2 styles");
  }
});

test("Apps Script renderer source parses as valid JavaScript without executing Google APIs", () => {
  assert.doesNotThrow(() => new vm.Script(rendererSource, { filename: "arquem-relatorios-anexos.gs" }));
});
