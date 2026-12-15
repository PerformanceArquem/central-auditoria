import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const main=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const extension=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');
const script=main+'\n'+extension;
const template='1T7dKL5aJA6dPoAUmfmtV4_ywDNwgaAE9nGy62o59gLA';
const modified=new Date('2026-11-10T13:00:00Z');
function environment(){
 const map=new Map();
 const properties={getProperty:key=>map.get(key)||null,
   setProperties:(values)=>{for(const [k,v] of Object.entries(values))map.set(k,v)}};
 const file={getMimeType:()=> 'application/vnd.google-apps.document', getLastUpdated:()=>modified};
 const context={PropertiesService:{getScriptProperties:()=>properties},
   ScriptApp:{getScriptId:()=> 'isolated-test-project'},
   DriveApp:{getFileById:(id)=>{if(id!==template)throw Error('Not found');return file}},
   DocumentApp:{openById:(id)=>{if(id!==template)throw Error('Not found');return {getBody:()=>({})}}},
   MimeType:{GOOGLE_DOCS:'application/vnd.google-apps.document'},console,Date};
 vm.createContext(context);vm.runInContext(script,context);
 return {context,map,file};
}
function authorizeIsolatedProject(map){
 map.set('ARQUEM_HOMOLOGATION_ISOLATED_PROJECT_ID','isolated-test-project');
 map.set('ARQUEM_HOMOLOGATION_MODE','isolated');
 map.set('ARQUEM_HOMOLOGATION_CONFIRMATION','ARQUEM-ISOLATED-HOMOLOGATION-ONLY');
}
test('capabilities blocked without configured or validated template',()=>{
 const {context,map}=environment();
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,false);
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID',template);
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,false);
});
test('validating PDF and Excel without email unlocks matching model',()=>{
 const {context,map}=environment();
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID',template);
 authorizeIsolatedProject(map);
 context.arquemTesteAnexosSemEnvio=()=>({ok:true,sent:false,files:[
   {name:'report.pdf'},{name:'report.xlsx'}]});
 const outcome=context.arquemValidarPublicacaoSemEnvio();
 assert.equal(outcome.sent,false);
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,true);
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID','different');
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,false);
});
test('refuses to activate attachments after a failed dry run',()=>{
 const {context,map}=environment();
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID',template);
 authorizeIsolatedProject(map);
 context.arquemTesteAnexosSemEnvio=()=>{throw Error('PDF export failed')};
 assert.throws(()=>context.arquemValidarPublicacaoSemEnvio(),/PDF export failed/);
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,false);
});
test('requires two generated attachments and no outgoing email',()=>{
 const {context,map}=environment();
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID',template);
 authorizeIsolatedProject(map);
 context.arquemTesteAnexosSemEnvio=()=>({ok:true,sent:true,files:[{},{}]});
 assert.throws(()=>context.arquemValidarPublicacaoSemEnvio(),/nao passaram/);
 assert.equal(context.arquemCapacidadesAnexos_().paperTemplateConfigured,false);
});

test('blocks real attachment homologation unless the runtime project is explicitly isolated',()=>{
 const {context,map}=environment();
 map.set('ARQUEM_PAPEL_TIMBRADO_DOC_ID',template);
 assert.throws(()=>context.arquemValidarPublicacaoSemEnvio(),/Homologação bloqueada/);
 assert.equal(map.has('ARQUEM_ATTACHMENTS_VALIDATED'),false);
});

test('blocks homologation when production mode is explicitly enabled',()=>{
 const {context,map}=environment();
 authorizeIsolatedProject(map);
 map.set('ARQUEM_PRODUCTION_MODE','true');
 assert.throws(()=>context.arquemValidarPublicacaoSemEnvio(),/Homologação bloqueada/);
 assert.equal(map.has('ARQUEM_ATTACHMENTS_VALIDATED'),false);
});

test('blocks every directly invocable attachment homologation entrypoint without isolated authorization',()=>{
 const {context,map}=environment();
 const entrypoints=[
  'arquemExecValidarPublicacaoSemEnvio',
  'arquemExecHomologarKeilaSemEnvio',
  'arquemHomologarSecoesSemEnvio',
  'arquemExecTesteKeilaSemEnvio',
  'arquemHomologarCSATSemEnvio',
  'arquemExecTesteAnexosSemEnvio',
  'arquemHomologarAjustesSemEnvio'
 ];
 for(const name of entrypoints){
  assert.equal(typeof context[name],'function',name+' must remain callable for the guard test');
  assert.throws(()=>context[name](),/Homologação bloqueada/,name+' must reject an unisolated runtime');
 }
 assert.equal(map.size,0,'blocked entrypoints must not write Script Properties');
});
