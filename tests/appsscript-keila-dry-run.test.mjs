import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const script=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const attachmentsScript=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const attachments=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const dispatcher=await readFile(new URL('../supabase/functions/audit-email-dispatch/index.ts',import.meta.url),'utf8');

test('Keila test packet is aggregate-only and never sends email',()=>{
 let sent=0,packet=null;
 const context={
  console:{log(){}},
  Date,JSON,
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>null,setProperties(){}})},
  MailApp:{sendEmail(){sent++;throw Error('Email must not be sent in dry-run')}},
  GmailApp:{sendEmail(){sent++;throw Error('Email must not be sent in dry-run')}},
  Utilities:{base64Encode(){return 'synthetic-base64'}}
 };
 vm.createContext(context);
 vm.runInContext(script,context);
 vm.runInContext(attachmentsScript,context);
 context.arquemExigirProjetoHomologacaoIsolado_=()=>({isolated:true});
 const blob=(type,name,size)=>({getContentType:()=>type,getName:()=>name,
  getBytes:()=>new Array(size).fill(0),setName(value){name=value;return this;}});
 context.arquemExecPdf_=()=>blob('application/pdf','Keila.pdf',3000);
 context.arquemExecXlsx_=()=>blob('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Keila.xlsx',2000);
 context.arquemInternalCreateReportAttachments_=(value)=>{
  packet=value;
  return [
   {getContentType:()=> 'application/pdf',getName:()=> 'Keila.pdf',getBytes:()=>new Array(3000).fill(0)},
   {getContentType:()=> 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    getName:()=> 'Keila.xlsx',getBytes:()=>new Array(2000).fill(0)}
  ];
 };
 const result=context.arquemTesteKeilaSemEnvio();
 assert.equal(sent,0);
 assert.equal(result.sent,false);
 assert.equal(result.ok,true);
 assert.equal(result.files.length,2);
 assert.deepEqual(Object.keys(packet.productionFlow).sort(),['entered','exited']);
 assert.equal(packet.productionFlow.entered,2);
 assert.equal(packet.productionFlow.exited,1);
 assert.equal(packet.productionQuality,undefined);
 assert.equal(packet.tickets,undefined);
 assert.equal(JSON.stringify(packet).includes('100769'),false);
 assert.equal(JSON.stringify(packet).includes('Cliente demonstrativo'),false);
 assert.equal(packet.schema,'arquem-mail-v1');
});


test('Supabase and Apps Script agree on aggregate-only Keila generator contract',()=>{
 assert.match(attachments,/attachmentsVersion:'arquem-6-keila-flow-only'/);
 assert.ok(attachments.includes("ARQUEM_KEILA_FLOW_VALIDATED_VERSION')==='arquem-6-keila-flow-only'"));
 assert.match(dispatcher,/attachmentsVersion==='arquem-6-keila-flow-only'/);
 assert.match(dispatcher,/attachmentsVersion!=='arquem-6-keila-flow-only'/);
 assert.doesNotMatch(dispatcher,/arquem-8-keila-movements/);
});
