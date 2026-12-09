import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const file=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const TEMPLATE='1T7dKL5aJA6dPoAUmfmtV4_ywDNwgaAE9nGy62o59gLA';
function harness(){
 const props=new Map([['MAIL_SECRET','unit-only-secret'],['ARQUEM_PAPEL_TIMBRADO_DOC_ID',TEMPLATE]]);
 let deliveries=0, exportRuns=0;
 const document={getBody:()=>({})},fileObj={getMimeType:()=> 'application/vnd.google-apps.document',getLastUpdated:()=>new Date('2026-11-09T00:00:00Z')};
 const context={
   PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props.get(k)||null,
      setProperty:(k,v)=>props.set(k,String(v)),
      setProperties:o=>{for(const [k,v] of Object.entries(o))props.set(k,v)}
   })},
   DriveApp:{getFileById:id=>{if(id!==TEMPLATE)throw Error('not found');return fileObj}},
   DocumentApp:{openById:id=>{if(id!==TEMPLATE)throw Error('not found');return document}},
   MimeType:{GOOGLE_DOCS:'application/vnd.google-apps.document'},
   ContentService:{MimeType:{JSON:'application/json'},createTextOutput:value=>({setMimeType(){return this},getContent(){return value}})},
   MailApp:{getRemainingDailyQuota:()=>500,sendEmail(){deliveries++}},
   console,Date,JSON
 };
 vm.createContext(context);vm.runInContext(file,context);
 // Helpers simulados: nenhuma chamada externa e MailApp.sendEmail apenas incrementa contador local.
 context.arquemEmailDeliveryControl_=(dados,scriptProps)=>{
   if(typeof dados.paused!=='boolean')throw Error('Estado inválido');
   scriptProps.setProperty('ARQUEM_EMAILS_PAUSED',String(dados.paused));
   return {sucesso:true,paused:dados.paused};
 };
 context.arquemTriageAction_=dados=>({sucesso:true,sent:dados.action==='triage_validate'?false:undefined,action:dados.action});
 // Override artifact generation; this verifies the integrated dispatch and lifecycle.
 context.arquemTesteAnexosSemEnvio=()=>{exportRuns++;return {ok:true,sent:false,files:[{name:'sample.pdf'},{name:'sample.xlsx'}]}};
 context.arquemCreateReportAttachments_=()=>[{name:'sample.pdf'},{name:'sample.xlsx'}];
 const post=data=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({token:'unit-only-secret',...data})}}).getContent());
 return {context,post,props,get deliveries(){return deliveries},get exportRuns(){return exportRuns}};
}
test('one doPost and one PDF/XLSX generator',()=>{
 assert.equal((file.match(/function doPost\s*\(/g)||[]).length,1);
 assert.equal((file.match(/function arquemCreateReportAttachments_\s*\(/g)||[]).length,1);
});
test('capabilities cannot announce ready before actual dry run',()=>{
 const h=harness();
 assert.equal(h.post({action:'capabilities'}).paperTemplateConfigured,false);
 assert.equal(h.deliveries,0);
});
test('unauthenticated health does not disclose readiness',()=>{
 const h=harness();
 const response=JSON.parse(h.context.doPost({postData:{contents:JSON.stringify({token:'wrong',action:'capabilities'})}}).getContent());
 assert.equal(response.sucesso,false);
 assert.equal(h.deliveries,0);
});
test('dry run validates template and capabilities without sending email',()=>{
 const h=harness();
 h.context.arquemValidarPublicacaoSemEnvio();
 const report=h.post({action:'capabilities'});
 assert.equal(report.paperTemplateConfigured,true);
 assert.deepEqual([...report.formats],['pdf','xlsx']);
 assert.equal(h.exportRuns,1);
 assert.equal(h.deliveries,0);
});
test('attachment sending remains gated until validated',()=>{
 const h=harness();
 const p={email:'destinatario@arquem.com.br',assunto:'Teste',texto:'Corpo',
  reportData:{schema:'arquem-mail-v1'}};
 assert.equal(h.post(p).sucesso,false);
 assert.equal(h.deliveries,0);
});
test('changing template invalidates previous approval',()=>{
 const h=harness();h.context.arquemValidarPublicacaoSemEnvio();
 h.props.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID','other-id');
 assert.equal(h.post({action:'capabilities'}).paperTemplateConfigured,false);
 assert.equal(h.deliveries,0);
});

test('envio direto fica bloqueado por padrão, inclusive sem propriedade configurada',()=>{
 const h=harness();
 assert.equal(h.props.has('ARQUEM_EMAILS_PAUSED'),false);
 const result=h.post({email:'destinatario@arquem.com.br',assunto:'Teste',texto:'Corpo'});
 assert.equal(result.sucesso,false);
 assert.equal(h.deliveries,0);
});

test('capabilities e validação de triagem permanecem disponíveis enquanto pausado',()=>{
 const h=harness();
 const capabilities=h.post({action:'capabilities'});
 assert.equal(capabilities.sucesso,true);
 const validation=h.post({action:'triage_validate',report:{schema:'arquem-triage-v1',items:[],metrics:{total:0}}});
 assert.equal(validation.sucesso,true);
 assert.equal(validation.sent,false);
 assert.equal(h.deliveries,0);
});

test('triage_send também é bloqueado enquanto a chave não autorizar envio',()=>{
 const h=harness();
 const result=h.post({action:'triage_send',report:{schema:'arquem-triage-v1',items:[],metrics:{total:0}}});
 assert.equal(result.sucesso,false);
 assert.equal(h.deliveries,0);
});

test('chave administrativa só altera a propriedade pelo helper autorizado',()=>{
 const h=harness();
 const paused=h.post({action:'email_delivery_control',paused:true,adminAuthorization:'Bearer fake-admin-session'});
 assert.equal(paused.sucesso,true);
 assert.equal(paused.paused,true);
 assert.equal(h.props.get('ARQUEM_EMAILS_PAUSED'),'true');
 const unpaused=h.post({action:'email_delivery_control',paused:false,adminAuthorization:'Bearer fake-admin-session'});
 assert.equal(unpaused.sucesso,true);
 assert.equal(unpaused.paused,false);
 assert.equal(h.props.get('ARQUEM_EMAILS_PAUSED'),'false');
 assert.equal(h.deliveries,0);
});

test('envio só é permitido no harness quando o backend libera explicitamente a propriedade',()=>{
 const h=harness();
 h.props.set('ARQUEM_EMAILS_PAUSED','true');
 assert.equal(h.post({email:'destinatario@arquem.com.br',assunto:'Teste',texto:'Corpo'}).sucesso,false);
 assert.equal(h.deliveries,0);
 h.props.set('ARQUEM_EMAILS_PAUSED','false');
 assert.equal(h.post({email:'destinatario@arquem.com.br',assunto:'Teste',texto:'Corpo'}).sucesso,true);
 assert.equal(h.deliveries,1);
});
