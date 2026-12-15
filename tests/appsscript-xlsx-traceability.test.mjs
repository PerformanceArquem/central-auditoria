import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const start=source.indexOf('function arquemXlsx_(p, keep)');
assert.notEqual(start,-1,'XLSX generator must exist');
const end=source.indexOf('\nfunction arquemCreateSheet_',start);
assert.notEqual(end,-1,'XLSX generator must have a clear end');
const xlsx=source.slice(start,end);

test('production XLSX creates all movement tabs before export',()=>{
  const chart=xlsx.indexOf("first.insertChart(chart)");
  const entries=xlsx.indexOf("['Entradas',moves.filter");
  const exits=xlsx.indexOf("['Saídas',moves.filter");
  const movements=xlsx.indexOf("['Movimentações',moves]");
  const validation=xlsx.indexOf("Rastreabilidade: aba incompleta");
  const exportCall=xlsx.lastIndexOf("UrlFetchApp.fetch(exportUrl");
  assert.ok(chart>=0,'executive chart should be inserted');
  assert.ok(entries>chart,'entries tab should be built after the dashboard');
  assert.ok(exits>entries,'exits tab should be built after entries');
  assert.ok(movements>exits,'movement ledger should be built after exits');
  assert.ok(validation>movements,'all movement tabs should be validated');
  assert.ok(exportCall>validation,'XLSX export must happen after traceability validation');
});

test('production XLSX does not return from an early export branch',()=>{
  const productionBranch=xlsx.indexOf('if(p.productionFlow){');
  const sectionStart=xlsx.indexOf("const sections=[['Entradas'",productionBranch);
  const earlyExport=xlsx.indexOf("UrlFetchApp.fetch(exportUrl",productionBranch);
  assert.ok(productionBranch>=0);
  assert.ok(sectionStart>productionBranch);
  assert.equal(earlyExport,-1,'no export call may interrupt production-flow sheet creation');
  assert.doesNotMatch(xlsx.slice(productionBranch,sectionStart),/return\s+exportResponse/);
});
