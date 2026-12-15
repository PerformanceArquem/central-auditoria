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
 const entrypoints=[...combined.matchAll(/function arquem(?:TesteKeila|HomologarKeila)SemEnvio\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/g)];
 assert.equal(entrypoints.length,2);
 for(const match of entrypoints)assert.doesNotMatch(match[1],/MailApp\\.sendEmail|GmailApp\\.sendEmail/);
});