import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const file=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const extension=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const TEMPLATE='1T7dKL5aJA6dPoAUmfmtV4_ywDNwgaAE9nGy62o59gLA';
function harness(){
 const props=new Map([['MAIL_SECRET','unit-only-secret'],['ARQUEM_PAPEL_TIMBRADO_DOC_ID',TEMPLATE]]);
 let deliveries=0, exportRuns=0; const sent=[];
 const document={getBody:()=>({})},fileObj={getMimeType:()=> 'application/vnd.google-apps.document',getLastUpdated:()=>new Date('2026-11-09T00:00:00Z')};
 const context={
   PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)||null,setProperties:o=>{for(const [k,v] of Object.entries(o))props.set(k,v)}
   })},
   DriveApp:{getFileById:id=>{if(id!==TEMPLATE)throw Error('not found');return fileObj}},
   DocumentApp:{openById:id=>{if(id!==TEMPLATE)throw Error('not found');return document}},
   MimeType:{GOOGLE_DOCS:'application/vnd.google-apps.document'},
   ContentService:{MimeType:{JSON:'application/json'},createTextOutput:value=>({setMimeType(){return this},getContent(){return value}})},
   MailApp:{getRemainingDailyQuota:()=>500,sendEmail(options){deliveries++;sent.push(options)}},
   console,Date,JSON
 };
 vm.createContext(context);vm.runInContext(extension,context);vm.runInContext(file,context);
 // Override artifact generation; this verifies the integrated dispatch and lifecycle.
 context.arquemTesteAnexosSemEnvio=()=>{exportRuns++;return {ok:true,sent:false,files:[{name:'sample.pdf'},{name:'sample.xlsx'}]}};
 context.arquemCreateReportAttachments_=()=>[{name:'sample.pdf'},{name:'sample.xlsx'}];
 const post=data=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({token:'unit-only-secret',...data})}}).getContent());
 return {context,post,props,sent,get deliveries(){return deliveries},get exportRuns(){return exportRuns}};
}
test('one doPost and one PDF/XLSX generator',()=>{
 assert.equal((file.match(/function doPost\s*\(/g)||[]).length,1);
 assert.equal((file.match(/function arquemCreateReportAttachments_\s*\(/g)||[]).length,1);
});
test('capabilities advertise HTML-only delivery without document generation',()=>{
 const h=harness(); const c=h.post({action:'capabilities'});
 assert.deepEqual([...c.formats],['html']);
 assert.equal(c.attachments,false); assert.equal(c.executiveHtmlReady,true);
 assert.equal(h.exportRuns,0); assert.equal(h.deliveries,0);
});
test('unauthenticated health does not disclose readiness',()=>{
 const h=harness();
 const response=JSON.parse(h.context.doPost({postData:{contents:JSON.stringify({token:'wrong',action:'capabilities'})}}).getContent());
 assert.equal(response.sucesso,false);
 assert.equal(h.deliveries,0);
});
test('HTML-only capability check does not create PDF/XLSX artifacts or send email',()=>{
 const h=harness(); const report=h.post({action:'capabilities'});
 assert.deepEqual([...report.formats],['html']);
 assert.equal(report.attachments,false);
 assert.equal(h.exportRuns,0); assert.equal(h.deliveries,0);
});
test('report is delivered as executive HTML only, with no PDF or Excel attachment',()=>{
 const h=harness();
 const result=h.post({email:'destinatario@arquem.com.br',assunto:'Relatório executivo',texto:'Versão em texto',
  reportData:{schema:'arquem-mail-v1',title:'Homologação HTML-only',from:'2026-12-01',to:'2026-12-02',
   metrics:{minutes:60,appointments:2,tickets:1}}});
 assert.equal(result.sucesso,true); assert.equal(result.formato,'html'); assert.equal(result.anexos,0);
 assert.equal(h.deliveries,1); assert.match(h.sent[0].htmlBody,/Homologação HTML-only/);
 assert.equal(Object.hasOwn(h.sent[0],'attachments'),false);
 assert.doesNotMatch(h.sent[0].htmlBody,/Abrir PDF|Abrir Excel/);
});
test('HTML-only capabilities do not depend on a document template',()=>{
 const h=harness();
 const c=h.post({action:'capabilities'});
 assert.deepEqual([...c.formats],['html']); assert.equal(c.attachments,false);
 assert.equal(h.deliveries,0); assert.equal(h.exportRuns,0);
});

test('executive email sends HTML only and never generates or attaches PDF/XLSX',()=>{
 assert.match(file,/arquemPrepararHtmlEmail_\(dados\)/);
 assert.doesNotMatch(file,/arquemCreateReportAttachments_\(dados\.reportData\)/);
 const dispatch=file.slice(file.indexOf('function doPost(e)'),file.indexOf('function arquemPrepararHtmlEmail_',file.indexOf('function doPost(e)')));\n assert.doesNotMatch(dispatch,/attachments\\s*:/);
 assert.match(file,/formato:'html'/);
});
