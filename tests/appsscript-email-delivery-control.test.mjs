import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../apps-script/email-delivery-control-guard.gs',import.meta.url),'utf8');
function harness({status=200,identity={ok:true,paused:true},lock=true}={}) {
  const props=new Map();const calls=[];
  const context={
    UrlFetchApp:{fetch:(url,options)=>{calls.push({url,options});return {
      getContentText:()=>JSON.stringify(identity),getResponseCode:()=>status
    };}},
    LockService:{getScriptLock:()=>({tryLock:()=>lock,releaseLock:()=>calls.push({released:true})})},
  };
  vm.createContext(context);vm.runInContext(source,context);
  return {run:(data)=>context.arquemEmailDeliveryControl_(data,{
    setProperty:(key,value)=>props.set(key,String(value))
  }),props,calls};
}
const token='Bearer header.payload.signature';

test('admin authorization is required before changing the Apps Script property',()=>{
  const h=harness();
  assert.throws(()=>h.run({paused:true}),/Sessão de administrador obrigatória/);
  assert.throws(()=>h.run({paused:true,adminAuthorization:'MAIL_SECRET'}),/Sessão de administrador obrigatória/);
  assert.equal(h.calls.length,0);
  assert.equal(h.props.size,0);
});

test('the existing backend must confirm an active authenticated admin session',()=>{
  for(const scenario of [
    {status:403,identity:{ok:false}},
    {status:200,identity:{ok:false,paused:true}},
    {status:200,identity:{ok:true,paused:'true'}},
  ]){
    const h=harness(scenario);
    assert.throws(()=>h.run({paused:true,adminAuthorization:token}),/Administrador não autorizado/);
    assert.equal(h.props.size,0);
  }
});

test('admin authorization is sent only as a Bearer header to the existing dispatcher',()=>{
  const h=harness();
  const result=h.run({paused:true,adminAuthorization:token});
  assert.equal(result.sucesso,true);
  assert.equal(result.paused,true);
  assert.equal(h.calls.filter(call=>call.url).length,1);
  assert.equal(h.calls.filter(call=>call.released).length,1);
  assert.equal(h.calls[0].url,'https://dvaaicqajlppuigeyejr.supabase.co/functions/v1/audit-email-dispatch');
  assert.equal(h.calls[0].options.headers.Authorization,token);
  assert.deepEqual(JSON.parse(h.calls[0].options.payload),{action:'email_delivery_control'});
  assert.equal(h.props.get('ARQUEM_EMAILS_PAUSED'),'true');
});

test('the provider state is not changed when the administrative lock is unavailable',()=>{
  const h=harness({lock:false});
  assert.throws(()=>h.run({paused:false,adminAuthorization:token}),/Alteração em andamento/);
  assert.equal(h.props.size,0);
});

test('only a boolean paused value can be persisted',()=>{
  const h=harness();
  assert.throws(()=>h.run({paused:'false',adminAuthorization:token}),/Estado inválido/);
  assert.equal(h.calls.length,0);
  assert.equal(h.props.size,0);
});
