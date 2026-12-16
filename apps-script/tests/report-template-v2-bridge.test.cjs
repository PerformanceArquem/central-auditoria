const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const bridgeSource = fs.readFileSync("apps-script/arquem-relatorios-template-v2.gs", "utf8");
const rendererSource = fs.readFileSync("apps-script/arquem-relatorios-anexos.gs", "utf8");
const mainSource = fs.readFileSync("apps-script/central-auditoria-emails-completo.gs", "utf8");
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


test("existing doPost preserves authentication and delegates capabilities and attachments to the V2 module", () => {
  const doPostStart = mainSource.indexOf("function doPost(e)");
  const capabilitiesStart = mainSource.indexOf("function arquemCapacidadesAnexos_()");
  const capabilitiesEnd = mainSource.indexOf("\n}", capabilitiesStart);
  assert.ok(doPostStart >= 0 && capabilitiesStart > doPostStart);
  const doPostEnd = mainSource.indexOf("\nfunction ", doPostStart + 10);
  const doPost = mainSource.slice(doPostStart, doPostEnd < 0 ? mainSource.length : doPostEnd);
  const capabilities = mainSource.slice(capabilitiesStart, capabilitiesEnd);
  const factoryStart = rendererSource.indexOf("const arquemInternalCreateReportAttachments_");
  const factoryEnd = rendererSource.indexOf("\n\n/**", factoryStart);
  const factory = rendererSource.slice(factoryStart, factoryEnd < 0 ? rendererSource.length : factoryEnd);

  assert.match(doPost, /getProperty\('MAIL_SECRET'\)/);
  assert.match(doPost, /dados\.token !== segredo/);
  assert.match(doPost, /dados\.action === 'capabilities'/);
  assert.match(doPost, /arquemCapacidadesAnexos_\(\)/);
  assert.match(doPost, /arquemInternalCreateReportAttachments_\(dados\.reportData\)/);
  assert.match(doPost, /anexos\.length !== 2/);
  assert.match(capabilities, /typeof arquemExecCapacidadesAnexos_ === 'function'/);
  assert.match(capabilities, /return arquemExecCapacidadesAnexos_\(\)/);
  assert.match(factory, /arquemExecPdf_\(packet, keep\)/);
  assert.match(factory, /arquemExecXlsx_\(packet, keep\)/);
  assert.match(factory, /finally\s*\{[\s\S]*setTrashed\(true\)/);
  assert.doesNotMatch(doPost, /MailApp\.sendEmail[\s\S]*before/);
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
        setPaddingTop(v) { calls.push(["cell", row, col, "paddingTop", v]); return this; },
        setPaddingBottom(v) { calls.push(["cell", row, col, "paddingBottom", v]); return this; },
        setPaddingLeft(v) { calls.push(["cell", row, col, "paddingLeft", v]); return this; },
        setPaddingRight(v) { calls.push(["cell", row, col, "paddingRight", v]); return this; },
        setAttributes: (v) => calls.push(["cell", row, col, "attributes", v]),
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
      brand: { colors: { background: "#FFFFFF", accent: "#00A6A6" } },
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
    x[3] === "background" && x[4] === "#00A6A6"));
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
        fontFamily: "Arial",
        title: { fill: "#17365D", fontColor: "#FFFFFF", fontSize: 16 },
        sectionHeader: { fill: "#4472C4", fontColor: "#FFFFFF", fontSize: 11 },
        indicatorCards: { fill: "#FFFFFF", accent: "#00A6A6", columns: 4 },
        tables: { headerFill: "#4472C4", headerFontColor: "#FFFFFF", alternatingRows: true, freezeHeader: true, autoFilter: true },
        numberFormats: { percentage: "0.0%", integer: "#,##0", decimal: "#,##0.00", date: "dd/mm/yyyy" },
        charts: { preferred: ["column", "doughnut", "line"], showLegend: true }
      }
    }
  });

  assert.ok(calls.some((x) => x[0] === "A1:H1" && x[1] === "setBackground" && x[2] === "#17365D"));
  assert.ok(calls.some((x) => x[0] === "A2:H2" && x[1] === "setBackground" && x[2] === "#17365D"));
  assert.ok(calls.some((x) => x[0] === "A1:H40" && x[1] === "setFontFamily" && x[2] === "Arial"));
  assert.ok(calls.some((x) => x[0] === 9 && x[1] === "setBackground" && x[2] === "#4472C4"));
});



test("workbook v2 styling preserves the executive dashboard and styles detail tabs only", () => {
  const calls = [];
  const makeRange = (sheetName, args) => {
    const range = {};
    for (const method of ["setFontFamily", "setFontColor", "setBackground", "setFontWeight", "setFontSize", "setBackgrounds"]) {
      range[method] = (...values) => {
        calls.push({ sheetName, args, method, values: JSON.parse(JSON.stringify(values)) });
        return range;
      };
    }
    return range;
  };
  const makeSheet = (name, lastRow, lastCol) => ({
    getName: () => name,
    getLastRow: () => lastRow,
    getLastColumn: () => lastCol,
    getRange: (...args) => makeRange(name, args)
  });
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const dashboard = makeSheet("Painel Executivo", 12, 8);
  const detail = makeSheet("Entradas", 3, 2);
  const empty = makeSheet("Sem dados", 0, 0);
  const ss = { getSheets: () => [dashboard, detail, empty] };
  const packet = {
    templateTokensV2: {
      brand: { colors: { background: "#FFFFFF" } },
      pdf: { backgroundColor: "#FFFFFF", alternateRowColor: "#F0F4FA" },
      excel: { headerFill: "#4472C4", alternateRowFill: "#F0F4FA",
        bodyFontColor: "#173453", fontFamily: "Arial",
        tables: { headerFill: "#4472C4", headerFontColor: "#FFFFFF", alternatingRows: true, freezeHeader: true, autoFilter: true } }
    }
  };

  assert.equal(runtime.arquemExecApplyV2ToWorkbook_(ss, packet), true);
  assert.equal(calls.some((call) => call.sheetName === "Painel Executivo"), false);
  assert.equal(calls.some((call) => call.sheetName === "Sem dados"), false);
  assert.ok(calls.some((call) => call.sheetName === "Entradas" &&
    call.method === "setBackground" && call.args.join(",") === "1,1,1,2" &&
    call.values[0] === "#4472C4"));
  const stripes = calls.find((call) => call.sheetName === "Entradas" &&
    call.method === "setBackgrounds");
  assert.ok(stripes, "detail rows should receive alternating backgrounds");
  assert.deepEqual(stripes.values[0], [["#F0F4FA", "#F0F4FA"], ["#FFFFFF", "#FFFFFF"]]);
  assert.equal(calls.some((call) => ["setValues", "setFormulas", "setRichTextValues"].includes(call.method)), false,
    "style pass must not rewrite cell values, formulas or rich-text values");
});

test("workbook legacy mode is a no-op and PDF table styling keeps legacy fallback", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  let workbookCalls = 0;
  assert.equal(runtime.arquemExecApplyV2ToWorkbook_({
    getSheets: () => { workbookCalls++; return []; }
  }, {}), false);
  assert.equal(workbookCalls, 0);

  const backgrounds = [];
  const table = {
    getNumRows: () => 3,
    getRow: (rowIndex) => ({
      getNumCells: () => 1,
      getCell: () => ({
        setBackgroundColor: (value) => backgrounds.push(value),
        setPaddingTop() { return this; }, setPaddingBottom() { return this; },
        setPaddingLeft() { return this; }, setPaddingRight() { return this; },
        setAttributes() { return this; },
        editAsText: () => ({
          setFontSize() { return this; },
          setForegroundColor() { return this; },
          setBold() { return this; }
        })
      })
    })
  };
  runtime.arquemExecEstilizarTabelaPdf_(table, {});
  assert.deepEqual(backgrounds, ["#173b65", "#ffffff", "#f3f7fc"]);
});


test("PDF and Excel row stripes remain visible with the real white manifest background", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const packet = { templateTokensV2: {
    pdf: { backgroundColor: "#FFFFFF", headingColor: "#4472C4", alternateRowColor: "#F0F4FA", bodyColor: "#173453",
      tables: { headerFill: "#4472C4", headerText: "#FFFFFF", alternateRows: true, grid: "#D9E2EC" } },
    excel: { headerFill: "#4472C4", alternateRowFill: "#F0F4FA",
      bodyFontColor: "#173453", fontFamily: "Arial" }
  }};
  const pdfBackgrounds = [];
  const table = {
    getNumRows: () => 3,
    getRow: (r) => ({ getNumCells: () => 1, getCell: () => ({
      setBackgroundColor: (v) => pdfBackgrounds.push(v),
      setPaddingTop() { return this; }, setPaddingBottom() { return this; },
      setPaddingLeft() { return this; }, setPaddingRight() { return this; },
      setAttributes() { return this; },
      editAsText: () => ({ setFontSize() { return this; }, setFontFamily() { return this; },
        setForegroundColor() { return this; }, setBold() { return this; } })
    }) })
  };
  runtime.arquemExecEstilizarTabelaPdf_(table, packet);
  assert.deepEqual(pdfBackgrounds, ["#4472C4", "#FFFFFF", "#F0F4FA"]);

  const fills = [];
  const sheet = {
    getName: () => "Detalhes", getLastRow: () => 3, getLastColumn: () => 1,
    getRange: (...args) => {
      const range = {};
      for (const method of ["setFontFamily", "setFontColor", "setBackground", "setFontWeight", "setFontSize", "setBackgrounds"]) {
        range[method] = (v) => { if (method === "setBackgrounds") fills.push(v); return range; };
      }
      return range;
    }
  };
  runtime.arquemExecApplyV2ToWorkbook_({ getSheets: () => [sheet] }, packet);
  assert.equal(JSON.stringify(fills[0]), JSON.stringify([["#F0F4FA"], ["#FFFFFF"]]));
});


test("PDF and Excel share identical risk and action-plan projections", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const packet = {
    riskMatrix: [{
      risk: "Fila sem previsão", probability: "Alta", impact: "Alto", level: "Crítico",
      evidence: "Chamado 123", action: "Cobrar atualização", owner: "Gestão", dueDate: "2026-12-18"
    }],
    actionPlan: [{
      action: "Regularizar apontamentos", priority: "Alta", owner: "Suporte",
      dueDate: "2026-12-19", status: "Em andamento", evidence: "Auditoria 456",
      expectedResult: "Fila atualizada", notes: "Acompanhar diariamente"
    }]
  };
  const risks = runtime.arquemExecRiskRows_(packet);
  const actions = runtime.arquemExecActionRows_(packet);
  assert.deepEqual(JSON.parse(JSON.stringify(risks[0])), [
    "Risco", "Probabilidade", "Impacto", "Nível", "Evidência", "Tratamento", "Responsável", "Prazo"
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(risks[1])), [
    "Fila sem previsão", "Alta", "Alto", "Crítico", "Chamado 123",
    "Cobrar atualização", "Gestão", "2026-12-18"
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(actions[0])), [
    "Ação", "Prioridade", "Responsável", "Prazo", "Status", "Evidência",
    "Resultado esperado", "Observações"
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(actions[1])), [
    "Regularizar apontamentos", "Alta", "Suporte", "2026-12-19", "Em andamento",
    "Auditoria 456", "Fila atualizada", "Acompanhar diariamente"
  ]);
  assert.equal(actions[1].length, 8, "PDF must no longer omit evidence and notes columns");
});

test("PDF and Excel consume the same distribution rows and limits", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const customers = Array.from({ length: 14 }, (_, i) => ({
    name: "Empresa " + (i + 1), minutes: (i + 1) * 60
  }));
  const packet = { customers };
  const distribution = runtime.arquemExecDistribution_(packet);
  assert.equal(distribution.kind, "customers");
  assert.equal(distribution.title, "Distribuição de horas por empresa");
  assert.equal(distribution.rows.length, 13, "shared projection should include the header plus 12 companies");
  assert.deepEqual(JSON.parse(JSON.stringify(distribution.rows[1])), ["Empresa 1", 1]);
  assert.deepEqual(JSON.parse(JSON.stringify(distribution.rows[12])), ["Empresa 12", 12]);
  assert.equal(distribution.rows.some((row) => row[0] === "Empresa 13"), false);

  const pdfStart = rendererSource.indexOf("function arquemAddExecutivePdfOverview_(");
  const excelStart = rendererSource.indexOf("function arquemAddExecutiveExcelDashboard_(");
  const pdfBody = rendererSource.slice(pdfStart, excelStart);
  const excelEnd = rendererSource.indexOf("\nfunction arquemExecPdf_(", excelStart);
  const excelBody = rendererSource.slice(excelStart, excelEnd);
  assert.match(pdfBody, /arquemExecDistribution_\(p\)/);
  assert.match(excelBody, /arquemExecDistribution_\(p\)/);
  assert.match(pdfBody, /arquemExecRiskRows_\(p\)/);
  assert.match(excelBody, /arquemExecRiskRows_\(p\)/);
  assert.match(pdfBody, /arquemExecActionRows_\(p\)/);
  assert.match(excelBody, /arquemExecActionRows_\(p\)/);
  assert.match(pdfBody, /arquemMetricasExecutivas_\(p\)/);
  assert.match(excelBody, /arquemMetricasExecutivas_\(p\)/);
});

test("shared distribution projection keeps production flow and activity behavior", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const flow = runtime.arquemExecDistribution_({ productionFlow: { entered: 17, exited: 9 } });
  assert.equal(flow.kind, "flow");
  assert.deepEqual(JSON.parse(JSON.stringify(flow.rows)), [
    ["Fluxo", "Quantidade"], ["Entradas", 17], ["Saídas", 9]
  ]);
  const activities = runtime.arquemExecDistribution_({
    activities: [{ name: "Monitoria", minutes: 90 }, { name: "Triagem", minutes: 30 }]
  });
  assert.equal(activities.kind, "activities");
  assert.deepEqual(JSON.parse(JSON.stringify(activities.rows)), [
    ["Atividade", "Horas"], ["Monitoria", 1.5], ["Triagem", 0.5]
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(runtime.arquemExecDistribution_({}).rows)), []);
});


test("executive email uses the same distribution, risk and action projections as PDF and Excel", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const packet = {
    title: "Consistência multiformato",
    from: "2026-12-01",
    to: "2026-12-07",
    metrics: { minutes: 600, appointments: 12, tickets: 8 },
    customers: [{ name: "Cliente <A>", minutes: 180 }, { name: "Cliente B", minutes: 120 }],
    riskMatrix: Array.from({ length: 7 }, (_, i) => ({
      risk: "Risco " + (i + 1), probability: "Alta", impact: "Alto", level: "Crítico",
      evidence: "Evidência " + (i + 1), action: "Tratar " + (i + 1),
      owner: "Gestão", dueDate: "2026-12-20"
    })),
    actionPlan: Array.from({ length: 7 }, (_, i) => ({
      action: "Ação " + (i + 1), priority: "Alta", owner: "Suporte",
      dueDate: "2026-12-21", status: "Em andamento", evidence: "Comprovação " + (i + 1),
      expectedResult: "Resultado " + (i + 1), notes: "Nota " + (i + 1)
    })),
    recommendations: Array.from({ length: 7 }, (_, i) => "Recomendação " + (i + 1))
  };

  const summary = runtime.arquemExecEmailSummary_(packet);
  assert.equal(summary.distribution.kind, "customers");
  assert.equal(summary.distribution.rows[1][0], "Cliente <A>");
  assert.equal(summary.riskTotal, 7);
  assert.equal(summary.actionTotal, 7);
  assert.equal(summary.recommendationTotal, 7);
  assert.equal(summary.risks.length, 5);
  assert.equal(summary.actions.length, 5);
  assert.equal(summary.recommendations.length, 5);
  assert.equal(summary.risks[0][4], "Evidência 1");
  assert.equal(summary.actions[0][5], "Comprovação 1");

  const html = runtime.arquemEmailHtmlExecutivo_(packet);
  assert.match(html, /Distribuição de horas por empresa/);
  assert.match(html, /Cliente &lt;A&gt;/);
  assert.match(html, /Risco 1/);
  assert.match(html, /evidência: Evidência 1/);
  assert.match(html, /Ação 1/);
  assert.match(html, /Comprovação 1/);
  assert.match(html, /Recomendação 1/);
  assert.match(html, /Riscos: 5 de 7/);
  assert.match(html, /Ações: 5 de 7/);
  assert.match(html, /Recomendações: 5 de 7/);
  assert.match(html, /detalhamento integral está nos anexos PDF e Excel/);
  assert.doesNotMatch(html, /Risco 6/);
  assert.doesNotMatch(html, /Ação 6/);
  assert.doesNotMatch(html, /Recomendação 6/);
});

test("executive email summary keeps production-flow figures and omits empty distribution", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const flow = runtime.arquemExecEmailSummary_({
    productionFlow: { entered: 11, exited: 8 }
  });
  assert.equal(flow.distribution.kind, "flow");
  assert.deepEqual(JSON.parse(JSON.stringify(flow.distribution.rows)), [
    ["Fluxo", "Quantidade"], ["Entradas", 11], ["Saídas", 8]
  ]);
  const empty = runtime.arquemExecEmailSummary_({});
  assert.equal(empty.distribution.kind, "none");
  assert.equal(empty.riskTotal, 0);
  assert.equal(empty.actionTotal, 0);
  assert.equal(empty.recommendationTotal, 0);
});


test("Keila aggregate report requires explicit valid entry and exit totals", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });

  const prepared = runtime.arquemPrepararPacoteKeila_({
    productionFlow: { entered: "17", exited: 9, movements: [{ id: 123 }] },
    metrics: { tickets: 99 },
    tickets: [{ id: 123 }],
    riskMatrix: [{ risk: "must not leak" }],
    actionPlan: [{ action: "must not leak" }],
    recommendations: ["must not leak"]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(prepared.productionFlow)), { entered: 17, exited: 9 });
  assert.deepEqual(JSON.parse(JSON.stringify(prepared.metrics)), { entered: 17, exited: 9 });
  for (const key of ["tickets", "riskMatrix", "actionPlan", "recommendations", "daily", "customers", "activities"]) {
    assert.deepEqual(JSON.parse(JSON.stringify(prepared[key])), [], key + " must be excluded from aggregate flow report");
  }
  assert.equal(prepared.productionFlow.movements, undefined);

  for (const invalid of [
    { entered: undefined, exited: 2 },
    { entered: null, exited: 2 },
    { entered: "", exited: 2 },
    { entered: "   ", exited: 2 },
    { entered: -1, exited: 2 },
    { entered: 1.5, exited: 2 },
    { entered: "not-a-number", exited: 2 },
    { entered: 1, exited: undefined }
  ]) {
    assert.throws(
      () => runtime.arquemPrepararPacoteKeila_({ productionFlow: invalid }),
      /Totais de entradas\/saídas ausentes ou inválidos/
    );
  }
});

test("aggregate flow rejects absent packet and preserves real zero totals", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  assert.throws(() => runtime.arquemPrepararPacoteKeila_(null), /Fluxo da Keila ausente/);
  const zero = runtime.arquemPrepararPacoteKeila_({
    productionFlow: { entered: 0, exited: 0 }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(zero.productionFlow)), { entered: 0, exited: 0 });
});


test("attachment factory validates packet, date range, row limits and cleans temporary files", () => {
  const factoryStart = rendererSource.indexOf("const arquemInternalCreateReportAttachments_");
  const factoryEnd = rendererSource.indexOf("\n\n/**", factoryStart);
  assert.ok(factoryStart >= 0 && factoryEnd > factoryStart, "attachment factory must exist");
  const factory = rendererSource.slice(factoryStart, factoryEnd);
  assert.match(factory, /packet\.schema !== 'arquem-mail-v1'/);
  assert.match(factory, /!\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\//);
  assert.match(factory, /from > to/);
  assert.match(factory, /arr\.length > 500/);
  assert.match(factory, /sum\+arr\.length,0\)>950/);
  assert.match(factory, /pdf\.setName\(base \+ '\.pdf'\)/);
  assert.match(factory, /xlsx\.setName\(base \+ '\.xlsx'\)/);
  assert.match(factory, /pdf\.getBytes\(\)\.length\+xlsx\.getBytes\(\)\.length/);
  assert.match(factory, /bytes>18\*1024\*1024/);
  assert.match(factory, /finally\s*\{[\s\S]*keep\.forEach/);
  assert.match(factory, /setTrashed\(true\)/);
});

test("PDF and XLSX export paths enforce their output formats and reject failed XLSX export", () => {
  const pdfStart = rendererSource.indexOf("function arquemExecPdf_(");
  const xlsxStart = rendererSource.indexOf("function arquemExecXlsx_(");
  const sheetStart = rendererSource.indexOf("function arquemExecCreateSheet_");
  const pdf = rendererSource.slice(pdfStart, xlsxStart);
  const xlsx = rendererSource.slice(xlsxStart, sheetStart);
  assert.match(pdf, /getAs\(MimeType\.PDF\)/);
  assert.match(xlsx, /response\.getResponseCode\(\)!==200/);
  assert.match(xlsx, /Exportação XLSX falhou: HTTP/);
  assert.match(xlsx, /application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet/);
  assert.match(xlsx, /setContentType\(/);
  assert.match(xlsx, /SpreadsheetApp\.flush\(\)/);
});

test("email attachment links allow HTTPS only, escape attributes and omit absent links", () => {
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime, { filename: "arquem-relatorios-template-v2.gs" });
  vm.runInContext(rendererSource, runtime, { filename: "arquem-relatorios-anexos.gs" });
  const packet = { title: "Links & integridade", from: "2026-12-01", to: "2026-12-02" };
  const safe = runtime.arquemEmailHtmlExecutivo_(packet, {
    pdfUrl: "https://drive.google.com/file/d/abc?name=relatorio&mode=view",
    xlsxUrl: "javascript:alert(1)"
  });
  assert.match(safe, /Abrir PDF/);
  assert.match(safe, /https:\/\/drive\.google\.com\/file\/d\/abc\?name=relatorio&amp;mode=view/);
  assert.doesNotMatch(safe, /Abrir Excel/);
  assert.doesNotMatch(safe, /javascript:/);
  const quoted = runtime.arquemEmailHtmlExecutivo_(packet, {
    pdfUrl: 'https://drive.google.com/file/d/abc?name="unsafe"'
  });
  assert.doesNotMatch(quoted, /Abrir PDF/);
  const absent = runtime.arquemEmailHtmlExecutivo_(packet, {});
  assert.doesNotMatch(absent, /Abrir PDF|Abrir Excel/);
});


test("V2 bridge carries detailed PDF page, cards, table and footer settings plus Excel sheet/format/chart settings", () => {
  const styles = context.arquemReportTemplateStylesV2_({ templateTokensV2: {
    brand: { colors: { background: "#FFFFFF" } },
    pdf: {
      pageSize: "A4", orientation: "landscape",
      margins: { top: 94, right: 26, bottom: 48, left: 26 },
      title: { size: 20, weight: "bold", color: "#082B55" },
      sectionHeading: { size: 11, weight: "bold", color: "#124A83" },
      body: { size: 9, color: "#26384A" },
      indicatorCards: { columns: 4, gap: 8, borderRadius: 6, accentTopBorder: true, layout: "horizontal" },
      tables: { headerFill: "#124A83", headerText: "#FFFFFF", alternateRows: true, grid: "#D9E2EC" },
      footer: { includePageNumber: true, includePeriod: true, includeConfidentiality: true, actionPlanBand: true }
    },
    excel: {
      titleFill: "#082B55", headerFill: "#124A83", alternateRowFill: "#F0F4FA",
      accentFill: "#08A6B7", bodyFontColor: "#26384A", fontFamily: "Arial",
      sheetNames: ["Painel Executivo", "Indicadores", "Dados"],
      title: { fill: "#082B55", fontColor: "#FFFFFF", fontSize: 16 },
      sectionHeader: { fill: "#124A83", fontColor: "#FFFFFF", fontSize: 11 },
      indicatorCards: { fill: "#FFFFFF", accent: "#08A6B7", columns: 4 },
      tables: { headerFill: "#124A83", headerFontColor: "#FFFFFF", alternatingRows: true, freezeHeader: true, autoFilter: true },
      numberFormats: { percentage: "0.0%", integer: "#,##0", decimal: "#,##0.00", date: "dd/mm/yyyy" },
      charts: { preferred: ["column", "doughnut", "line"], showLegend: true }
    }
  }});
  assert.equal(styles.pdf.layout.orientation, "landscape");
  assert.equal(styles.pdf.layout.margins.top, 94);
  assert.equal(styles.pdf.layout.indicatorCards.borderRadius, 6);
  assert.equal(styles.pdf.layout.tables.grid, "#D9E2EC");
  assert.equal(styles.pdf.layout.footer.actionPlanBand, true);
  assert.deepEqual(Array.from(styles.excel.layout.sheetNames), ["Painel Executivo", "Indicadores", "Dados"]);
  assert.equal(styles.excel.layout.numberFormats.date, "dd/mm/yyyy");
  assert.equal(styles.excel.layout.charts.showLegend, true);
});


test("PDF page setup sends A4 landscape dimensions and all four configured margins to Docs API", () => {
  let request;
  const runtime = {
    UrlFetchApp: { fetch: (url, options) => {
      request = { url, options };
      return { getResponseCode: () => 200 };
    }},
    ScriptApp: { getOAuthToken: () => "mock-token" }
  };
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime);
  vm.runInContext(rendererSource, runtime);
  const result = runtime.arquemExecApplyPdfPageSetup_("doc-123", {
    pageSize: "A4", orientation: "landscape",
    margins: { top: 94, right: 26, bottom: 48, left: 26 }
  });
  const payload = JSON.parse(request.options.payload);
  const style = payload.requests[0].updateDocumentStyle.documentStyle;
  assert.match(request.url, /documents\/doc-123:batchUpdate/);
  assert.equal(style.pageSize.width.magnitude, 841.89);
  assert.equal(style.pageSize.height.magnitude, 595.28);
  assert.equal(style.marginTop.magnitude, 94);
  assert.equal(style.marginRight.magnitude, 26);
  assert.equal(style.marginBottom.magnitude, 48);
  assert.equal(style.marginLeft.magnitude, 26);
  assert.equal(result.orientation, "landscape");
});

test("Excel number formats and chart preferences are applied from V2 tokens", () => {
  const calls = [];
  const headers = ["Data", "Média", "Índice qualidade", "Chamados"];
  const sheet = {
    getLastRow: () => 3, getLastColumn: () => headers.length,
    getRange: (...args) => ({
      getDisplayValues: () => [headers],
      setNumberFormat: (format) => calls.push({ args, format })
    })
  };
  const runtime = {};
  vm.createContext(runtime);
  vm.runInContext(bridgeSource, runtime);
  vm.runInContext(rendererSource, runtime);
  const packet = { templateTokensV2: {
    excel: {
      numberFormats: { percentage: "0.0%", integer: "#,##0", decimal: "#,##0.00", date: "dd/mm/yyyy" },
      charts: { preferred: ["column", "doughnut", "line"], showLegend: true }
    }
  }};
  assert.equal(runtime.arquemExecApplyExcelNumberFormats_({ getSheets: () => [sheet] }, packet), true);
  assert.deepEqual(calls.map(x => x.format), ["dd/mm/yyyy", "#,##0.00", "0.0%", "#,##0"]);
  assert.equal(runtime.arquemExecPreferredChartType_(packet, "column", true), "doughnut");
  assert.equal(runtime.arquemExecPreferredChartType_(packet, "column", false), "column");
});
