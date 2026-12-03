import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import XLSX from 'xlsx';import {jsPDF} from 'jspdf';import JSZip from 'jszip';
const source=readFileSync(new URL('../monitoria-packages.js',import.meta.url),'utf8');
const sandbox={location:{origin:'https://central-auditoria-iota.vercel.app'},document:{readyState:'loading',addEventListener(){}},window:{XLSX,jspdf:{jsPDF},JSZip},URL,Date,Number,String,Math,Array,Map,Set,ArrayBuffer,Uint8Array,encodeURIComponent};
vm.runInNewContext(source.replace(/\}\)\(\);\s*$/,'globalThis.__exports={workbook,consolidatedWorkbook,finalReportPDF,groupRows};})();'),sandbox);
test('real Excel, PDF and ZIP binaries isolate collaborators and retain approved means',async()=>{
 const {workbook,consolidatedWorkbook,finalReportPDF,groupRows}=sandbox.__exports;
 const a={id:'123e4567-e89b-42d3-a456-426614174001',collaborator_name:'Ana',reviewer_name:'Qualidade',sector:'Suporte',channel:'voice',recording_kind:'outbound',source_id:'111',monitored_at:'2026-12-02',score_suggested:94,score_approved:92,review_status:'approved',criteria:[{id:'R04',decision:'parcial',deducted:5}],critical_findings:[],critical_confirmed:false};
 const b={...a,id:'123e4567-e89b-42d3-a456-426614174002',collaborator_name:'Bruno',channel:'chat',recording_kind:null,source_id:'222',review_status:'provisional',score_approved:null};
 const range={from:'2026-12-01',to:'2026-12-31',channel:'all',label:'Mensal'},groups=groupRows([a,b]),zip=new JSZip();
 zip.file('Resumo_Geral_Monitorias.xlsx',consolidatedWorkbook(groups,range));
 for(const [name,rows] of groups){const folder=zip.folder(name);folder.file('Notas_Monitoria.xlsx',workbook(rows));folder.file('Relatorio_Final_Monitoria.pdf',finalReportPDF(rows,range));}
 const reopened=await JSZip.loadAsync(await zip.generateAsync({type:'uint8array'}));
 const summary=XLSX.read(await reopened.file('Resumo_Geral_Monitorias.xlsx').async('uint8array'),{type:'array'});const data=XLSX.utils.sheet_to_json(summary.Sheets['Resumo por colaborador'],{header:1});assert.equal(data[1][0],'Ana');assert.equal(data[1][9],92);assert.equal(data[2][0],'Bruno');assert.ok(!data[2][9]);
 for(const [name,id] of [['Ana','111'],['Bruno','222']]){const excel=XLSX.read(await reopened.file(name+'/Notas_Monitoria.xlsx').async('uint8array'),{type:'array'});const notes=XLSX.utils.sheet_to_json(excel.Sheets.Notas,{header:1});assert.equal(notes.length,2);assert.equal(notes[1][1],name);assert.equal(String(notes[1][4]),id);const pdf=await reopened.file(name+'/Relatorio_Final_Monitoria.pdf').async('uint8array');assert.equal(Buffer.from(pdf.subarray(0,5)).toString(),'%PDF-');assert.ok(pdf.length>2000);}
});
