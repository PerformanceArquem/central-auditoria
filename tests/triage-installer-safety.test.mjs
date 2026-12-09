import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const installer=new URL('../scripts/install-triage-extension.mjs',import.meta.url);
const triageSource="function arquemTriageAction_(dados) { return {sucesso:true,sent:false}; }";
const guardSource="function arquemEmailDeliveryControl_(dados,props) { if(typeof dados.paused!=='boolean')throw Error('Estado inválido'); props.setProperty('ARQUEM_EMAILS_PAUSED',String(dados.paused)); return {sucesso:true,paused:dados.paused}; }";
const baseline=`function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const segredo = props.getProperty('MAIL_SECRET');
  const dados = JSON.parse(e.postData.contents || '{}');
  if (dados.token !== segredo) throw new Error('Acesso não autorizado');
  if (dados.action === 'capabilities') { return resposta({sucesso:true}); }
  const email = String(dados.email || '').trim();
  MailApp.sendEmail(email,'assunto','texto');
}`;

test('instalador coloca validação antes da chave e triage_send depois da chave; é idempotente',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'arquem-triage-installer-'));
 try{
  const remote=join(temp,'remote');await mkdir(remote);
  const code=join(remote,'Code.js'),triage=join(temp,'triage.gs'),guard=join(temp,'guard.gs');
  await writeFile(code,baseline);await writeFile(triage,triageSource);await writeFile(guard,guardSource);
  const run=()=>execFileSync(process.execPath,[installer.pathname,remote,triage,guard],{encoding:'utf8',stdio:'pipe'});
  run();
  const installed=await readFile(code,'utf8');
  const order=[
   installed.indexOf("dados.action === 'email_delivery_control'"),
   installed.indexOf("dados.action === 'capabilities'"),
   installed.indexOf("dados.action === 'triage_validate'"),
   installed.indexOf("props.getProperty('ARQUEM_EMAILS_PAUSED') !== 'false'"),
   installed.indexOf("dados.action === 'triage_send'"),
   installed.indexOf("const email = String(dados.email || '').trim();")
  ];
  assert.ok(order.every((value)=>value>=0),'todos os pontos de controle devem existir');
  assert.deepEqual([...order].sort((a,b)=>a-b),order,'a ordem precisa ser: controle admin, capabilities, validação, trava, envio, envio geral');
  assert.equal(await readFile(join(remote,'intelligence-triage-mail.js'),'utf8'),triageSource);
  assert.equal(await readFile(join(remote,'email-delivery-control-guard.js'),'utf8'),guardSource);
  run();
  const twice=await readFile(code,'utf8');
  assert.equal((twice.match(/ARQUEM_EMAILS_PAUSED/g)||[]).length,1);
  assert.equal((twice.match(/dados\.action === 'triage_validate'/g)||[]).length,1);
  assert.equal((twice.match(/dados\.action === 'triage_send'/g)||[]).length,1);
 }finally{await rm(temp,{recursive:true,force:true});}
});
