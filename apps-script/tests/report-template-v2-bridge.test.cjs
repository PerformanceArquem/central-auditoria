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

test("executive email renderer applies v2 tokens to the generated HTML at runtime", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const html = runtime.arquemEmailHtmlExecutivo_({
    schema: "arquem-mail-v1",
    title: "Relatório <V2>",
    from: "2026-11-01",
    to: "2026-11-30",
    metrics: { minutes: 120, appointments: 4, tickets: 3 },
    templateTokensV2: {
      pdf: { headingColor: "#4472C4" },
      email: {
        maxWidth: 700,
        fontFamily: "Arial, sans-serif",
        textColor: "#173453",
        backgroundColor: "#F0F4F8",
        primaryColor: "#17365D",
        accentColor: "#00A6A6",
        spacingUnit: 8
      }
    },
    recommendations: ["Revisar a fila prioritária"]
  }, {
    pdfUrl: "https://example.invalid/report.pdf",
    xlsxUrl: "javascript:alert(1)"
  });

  assert.match(html, /max-width:700px/);
  assert.match(html, /background:#17365D/);
  assert.match(html, /background:#F0F4F8/);
  assert.match(html, /color:#4472C4/);
  assert.match(html, /color:#173453/);
  assert.match(html, /Relatório &lt;V2&gt;/);
  assert.match(html, /Recomendação: Revisar a fila prioritária/);
  assert.match(html, /Abrir PDF/);
  assert.doesNotMatch(html, /javascript:alert/);
  assert.doesNotMatch(html, /Abrir Excel/);
});

test("executive email renderer keeps legacy styles when v2 tokens are absent", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const html = runtime.arquemEmailHtmlExecutivo_({
    schema: "arquem-mail-v1",
    title: "Relatório legado",
    from: "2026-11-01",
    to: "2026-11-02",
    metrics: { minutes: 60, appointments: 1, tickets: 1 }
  });

  assert.match(html, /max-width:760px/);
  assert.match(html, /background:#082B55/);
  assert.match(html, /background:#EAF2F8/);
  assert.match(html, /color:#124A83/);
});

test("PDF executive overview applies v2 colors and font through mocked document services", () => {
  const calls = [];
  const chain = (label) => ({
    setBold: (v) => { calls.push([label, "bold", v]); return chain(label); },
    setFontSize: (v) => { calls.push([label, "fontSize", v]); return chain(label); },
    setForegroundColor: (v) => { calls.push([label, "color", v]); return chain(label); },
    setFontFamily: (v) => { calls.push([label, "fontFamily", v]); return chain(label); }
  });
  const paragraph = (label) => ({
    setAlignment: (v) => { calls.push([label, "alignment", v]); return paragraph(label); },
    setHeading: (v) => { calls.push([label, "heading", v]); return paragraph(label); },
    editAsText: () => chain(label)
  });
  const body = {
    appendParagraph: (value) => paragraph(value),
    appendTable: (rows) => ({
      getCell: (row, col) => ({
        setBackgroundColor: (v) => calls.push(["cell", row, col, "background", v]),
        editAsText: () => chain("cell-" + row + "-" + col),
        setVerticalAlignment: (v) => calls.push(["cell", row, col, "vertical", v])
      })
    }),
    appendHorizontalRule: () => calls.push(["horizontalRule"])
  };
  const runtime = {
    DocumentApp: {
      HorizontalAlignment: { CENTER: "CENTER" },
      ParagraphHeading: { TITLE: "TITLE", HEADING1: "HEADING1" },
      VerticalAlignment: { CENTER: "CENTER" }
    }
  };
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  runtime.arquemAddExecutivePdfOverview_(body, {
    title: "PDF V2",
    from: "2026-11-01",
    to: "2026-11-30",
    metrics: { minutes: 60, appointments: 1, tickets: 1 },
    templateTokensV2: {
      pdf: {
        titleColor: "#17365D",
        headingColor: "#4472C4",
        bodyColor: "#173453",
        fontFamily: "Arial",
        spacingUnit: 8
      },
      excel: { accentFill: "#00A6A6" }
    }
  });

  assert.ok(calls.some((x) => x[0] === "PDF V2" && x[1] === "color" && x[2] === "#17365D"));
  assert.ok(calls.some((x) => x[0] === "PDF V2" && x[1] === "fontFamily" && x[2] === "Arial"));
  assert.ok(calls.some((x) => x[0] === "ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA" &&
    x[1] === "color" && x[2] === "#00A6A6"));
  assert.ok(calls.some((x) => x[0] === "cell" && x[1] === 0 && x[2] === 0 &&
    x[3] === "background" && x[4] === "#17365D"));
});

test("Excel executive dashboard applies v2 fills and font through mocked spreadsheet services", () => {
  const calls = [];
  const range = (address) => {
    const methods = ["merge", "setValue", "setBackground", "setFontColor", "setFontWeight",
      "setFontSize", "setHorizontalAlignment", "setVerticalAlignment", "setFontFamily", "setWrap"];
    const out = {};
    methods.forEach((method) => {
      out[method] = (value) => {
        calls.push([address, method, value]);
        return out;
      };
    });
    return out;
  };
  const sheet = {
    setHiddenGridlines: (v) => calls.push(["sheet", "hiddenGridlines", v]),
    setColumnWidths: (...v) => calls.push(["sheet", "columnWidths", ...v]),
    setColumnWidth: (...v) => calls.push(["sheet", "columnWidth", ...v]),
    getRange: (address) => range(address),
    setRowHeight: (...v) => calls.push(["sheet", "rowHeight", ...v]),
    setRowHeights: (...v) => calls.push(["sheet", "rowHeights", ...v]),
    setFrozenRows: (v) => calls.push(["sheet", "frozenRows", v])
  };
  const runtime = {
    Charts: { ChartType: { PIE: "PIE", BAR: "BAR" } }
  };
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  runtime.arquemAddExecutiveExcelDashboard_({
    insertSheet: (name, index) => {
      calls.push(["spreadsheet", "insertSheet", name, index]);
      return sheet;
    }
  }, {
    title: "Excel V2",
    from: "2026-11-01",
    to: "2026-11-30",
    metrics: { minutes: 60, appointments: 1, tickets: 1 },
    templateTokensV2: {
      excel: {
        titleFill: "#17365D",
        headerFill: "#4472C4",
        accentFill: "#00A6A6",
        bodyFontColor: "#173453",
        fontFamily: "Arial"
      }
    }
  });

  assert.ok(calls.some((x) => x[0] === "A1:H1" && x[1] === "setBackground" && x[2] === "#17365D"));
  assert.ok(calls.some((x) => x[0] === "A2:H2" && x[1] === "setBackground" && x[2] === "#4472C4"));
  assert.ok(calls.some((x) => x[0] === "A1:H40" && x[1] === "setFontFamily" && x[2] === "Arial"));
  assert.ok(calls.some((x) => x[0] === "A9:H9" && x[1] === "setBackground" && x[2] === "#17365D"));
});



test("V3 HTML-only renderer presents executive sections using only supplied data", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const html = runtime.arquemEmailHtmlExecutivoV3_({
    schema: "arquem-mail-v1",
    title: "Painel <Executivo>",
    from: "2026-12-01",
    to: "2026-12-07",
    metrics: { minutes: 480, appointments: 8, tickets: 5 },
    comparison: { summary: "Volume estável", value: "sem variação calculada" },
    queueMetrics: [
      { queue: "Suporte", opened: 4, closed: 3, pending: 1, risk: 1 },
      { queue: "Produção", opened: 2, closed: 2, pending: 0, risk: 0 }
    ],
    riskMatrix: [{ risk: "Previsão vencida", level: "Alto", action: "Revisão pela gestão" }],
    tickets: [{ id: "T-100", sector: "Suporte", status: "Em andamento", owner: "Equipe A" }],
    analysis: { summary: "Há uma pendência prioritária.", findings: "Previsão vencida identificada." },
    recommendations: ["Revisar a fila prioritária"],
    actionPlan: [{ action: "Revisar chamado", owner: "Gestão", dueDate: "2026-12-09", status: "Pendente" }]
  });

  assert.match(html, /PAINEL EXECUTIVO V3/);
  assert.match(html, /Painel &lt;Executivo&gt;/);
  assert.match(html, /EVOLUÇÃO DO PERÍODO/);
  assert.match(html, /DESEMPENHO POR FILA/);
  assert.match(html, /MATRIZ DE RISCOS/);
  assert.match(html, /CHAMADOS QUE EXIGEM ATENÇÃO/);
  assert.match(html, /ANÁLISE GERENCIAL/);
  assert.match(html, /RECOMENDAÇÕES/);
  assert.match(html, /PLANO DE AÇÃO/);
  assert.match(html, /Revisão pela gestão/);
  assert.match(html, /T-100/);
  assert.doesNotMatch(html, /Abrir PDF|Abrir Excel|\.pdf|\.xlsx/i);
  assert.doesNotMatch(html, /undefined|null/);
});

test("V3 HTML-only renderer omits unavailable sections instead of inventing metrics", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const html = runtime.arquemEmailHtmlExecutivoV3_({
    title: "Relatório sem detalhamento",
    from: "2026-12-01",
    to: "2026-12-01",
    metrics: { minutes: 60, appointments: 1, tickets: 1 }
  });

  assert.match(html, /HORAS APONTADAS/);
  assert.match(html, /RESUMO DO PERÍODO/);
  assert.doesNotMatch(html, /DESEMPENHO POR FILA|MATRIZ DE RISCOS|PLANO DE AÇÃO/);
  assert.doesNotMatch(html, /Abrir PDF|Abrir Excel/);
});
