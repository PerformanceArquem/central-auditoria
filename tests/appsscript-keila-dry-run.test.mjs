import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const main=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const extension=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');

test('Keila flow sanitizer retains aggregate totals and removes individual and quality data',()=>{
 const context={}; vm.createContext(context); vm.runInContext(extension,context);
 const packet={
  schema:'arquem-mail-v1',productionFlow:{entered:2,exited:1,movements:[{id:'101001'}]},
  productionQuality:[{name:'Pessoa teste',average:9}],tickets:[{id:'101001'}],
  collaborators:[{name:'Pessoa teste'}],metrics:{minutes:60}
 };
 const safe=context.arquemPrepararPacoteKeila_(packet);
 assert.deepEqual(JSON.parse(JSON.stringify(safe.productionFlow)),{entered:2,exited:1});
 assert.deepEqual(JSON.parse(JSON.stringify(safe.metrics)),{entered:2,exited:1});
 for(const key of ['productionQuality','tickets','collaborators','daily','customers','activities','csatRatings','productionWorkload'])
  assert.deepEqual(JSON.parse(JSON.stringify(safe[key])),[],key+' must be excluded');
 assert.doesNotMatch(JSON.stringify(safe),/101001|Pessoa teste/);
});

test('Keila homologation entrypoint is guarded and does not send email',()=>{
 const combined=main+'\n'+extension;
 assert.match(combined,/function arquemTesteKeilaSemEnvio\(\)\s*\{\s*arquemExigirProjetoHomologacaoIsolado_\(\)/);
 assert.match(combined,/function arquemHomologarKeilaSemEnvio\(\)\s*\{\s*arquemExigirProjetoHomologacaoIsolado_\(\)/);
 const entrypoints=['function arquemTesteKeilaSemEnvio() {','function arquemHomologarKeilaSemEnvio() {'];
 for(const signature of entrypoints){
  const startAt=combined.indexOf(signature);
  assert.notEqual(startAt,-1,signature+' must exist');
  const endAt=combined.indexOf('\\n}',startAt);
  assert.notEqual(endAt,-1,signature+' must close');
  const body=combined.slice(startAt,endAt);
  assert.doesNotMatch(body,/MailApp\\.sendEmail|GmailApp\\.sendEmail/);
 }
});