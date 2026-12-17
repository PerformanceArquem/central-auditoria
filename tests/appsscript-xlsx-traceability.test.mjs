import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const start=source.indexOf('function arquemExecXlsx_(p, keep)');
assert.notEqual(start,-1,'XLSX generator must exist');
const end=source.indexOf('\nfunction ',start+20);
assert.notEqual(end,-1,'XLSX generator must have a clear end');
const xlsx=source.slice(start,end);

test('production XLSX creates all movement tabs before export',()=>{
  const dashboard=xlsx.indexOf('arquemAddExecutiveExcelDashboard_(ss,p)');
  const sections=xlsx.indexOf("const sections=[['Entradas'");
  const validation=xlsx.indexOf('Rastreabilidade: aba incompleta');
  const exportCall=xlsx.lastIndexOf('UrlFetchApp.fetch(url');
  assert.ok(dashboard>=0,'executive dashboard should be built');
  assert.ok(sections>dashboard,'movement tabs should be built after the dashboard');
  assert.ok(validation>sections,'all movement tabs should be validated');
  assert.ok(exportCall>validation,'XLSX export must happen after traceability validation');
});

test('production XLSX does not return from an early export branch',()=>{
  const productionBranch=xlsx.indexOf('if(p.productionFlow){');
  const sectionStart=xlsx.indexOf("const sections=[['Entradas'",productionBranch);
  const earlyExport=xlsx.indexOf('UrlFetchApp.fetch(',productionBranch);
  assert.ok(productionBranch>=0);
  assert.ok(sectionStart>productionBranch);
  assert.ok(earlyExport<0 || earlyExport>sectionStart,'no export call may interrupt production-flow sheet creation');
  assert.doesNotMatch(xlsx.slice(productionBranch,sectionStart),/return\s+exportResponse/);
});
