import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';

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
  if (dados.action === 'voice_chat_preview') return resposta({preview:true});
  MailApp.sendEmail(email,'assunto','texto');
  return resposta({sucesso:true});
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
   installed.indexOf("dados.action !== 'voice_chat_preview' && props.getProperty('ARQUEM_EMAILS_PAUSED') !== 'false'"),
   installed.indexOf("dados.action === 'triage_send'"),
   installed.indexOf("const email = String(dados.email || '').trim();")
  ];
  assert.ok(order.every((value)=>value>=0),'todos os pontos de controle devem existir');
  assert.deepEqual([...order].sort((a,b)=>a-b),order,'a ordem precisa ser: controle admin, capabilities, validação, trava, envio, envio geral');
  assert.equal(await readFile(join(remote,'intelligence-triage-mail.js'),'utf8'),triageSource);
  assert.equal(await readFile(join(remote,'email-delivery-control-guard.js'),'utf8'),guardSource);

  const properties=new Map([['MAIL_SECRET','unit-secret']]);
  let sends=0,triageSends=0;
  const context={
   PropertiesService:{getScriptProperties:()=>({getProperty:key=>properties.get(key)??null})},
   resposta:value=>value,
   MailApp:{sendEmail:()=>{sends++;}},
   arquemTriageAction_:data=>{if(data.action==='triage_send')triageSends++;return {sucesso:true,sent:data.action!=='triage_validate'};},
   arquemEmailDeliveryControl_:(data,props)=>{props.setProperty('ARQUEM_EMAILS_PAUSED',String(data.paused));return {sucesso:true,paused:data.paused};}
  };
  const doPost=vm.runInNewContext(installed + '\n' + 'doPost;',context);
  const post=action=>doPost({postData:{contents:JSON.stringify({token:'unit-secret',action,email:'user@arquem.com.br',assunto:'Teste',texto:'Corpo'})}});
  assert.equal(post('capabilities').sucesso,true);
  assert.equal(post('triage_validate').sent,false);
  assert.equal(post('voice_chat_preview').preview,true);
  assert.throws(()=>post('triage_send'),/Envio de e-mails desligado/);
  assert.throws(()=>post('dispatch'),/Envio de e-mails desligado/);
  assert.equal(sends,0);
  assert.equal(triageSends,0);
  properties.set('ARQUEM_EMAILS_PAUSED','false');
  assert.equal(post('triage_send').sent,true);
  assert.equal(post('dispatch').sucesso,true);
  assert.equal(sends,1);
  assert.equal(triageSends,1);

  run();
  const twice=await readFile(code,'utf8');
  assert.equal((twice.match(/ARQUEM_EMAILS_PAUSED/g)||[]).length,1);
  assert.equal((twice.match(/dados\.action === 'triage_validate'/g)||[]).length,1);
  assert.equal((twice.match(/dados\.action === 'triage_send'/g)||[]).length,1);
 }finally{await rm(temp,{recursive:true,force:true});}
});
