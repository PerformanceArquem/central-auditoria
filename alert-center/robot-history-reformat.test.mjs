import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseRobotAction,revisedRobotText} from './robot-history-reformat.mjs';
const snapshot='Olá, Letícia! Tudo bem?\n\nVimos que este chamado está há 9 dias sem atualização, com último registro em 17/11/2026 e está na fila da Implantação há 23 dias, desde 29/10/2026.\n\nPoderia, por gentileza, nos atualizar sobre o andamento deste chamado e os próximos passos?\n\nAlan — Qualidade | Ticket Manager\nMensagem automática autorizada\n\nCENTRAL-ROBOT-NOTE:101475:2026-12-01';
function fixture({changed=false,wrongAuthor=false,fail=false}={}){
 let count=0,patches=[];
 const original={id:7,type:1,createdBy:{id:wrongAuthor?'2':'1'},createdDate:'2026-12-01T12:13:00Z',description:snapshot,timeAppointments:[],attachments:[]};
 let a={...original};
 const readTicket=async()=>{count++;return {id:101475,actions:[{id:1,description:'Cliente'},changed&&count===2?{...a,description:'Edição humana'}:a]};};
 const patchAction=async(id,payload)=>{patches.push({id,payload});if(fail)throw Error('network');a={...a,...payload};};
 return {patches,options:{ticketId:'101475',day:'2026-12-01',snapshot,authorId:'1',readTicket,patchAction}};
}
test('preview preserves factual dates and durations without writes',async()=>{
 const f=fixture(),r=await reviseRobotAction(f.options);
 assert.equal(r.status,'ready');assert.equal(f.patches.length,0);
 assert.match(r.text,/9 dias úteis/);assert.match(r.text,/23 dias úteis/);assert.match(r.text,/17\/11\/2026/);
 assert.doesNotMatch(r.text,/Mensagem automática|CENTRAL-/);
});
test('edits only the existing internal action and confirms same identity and attachments',async()=>{
 const f=fixture(),r=await reviseRobotAction({...f.options,mode:'execute'});
 assert.equal(r.status,'updated');assert.equal(f.patches.length,1);
 assert.deepEqual(Object.keys(f.patches[0].payload).sort(),['createdBy','createdDate','description','id','type']);
 assert.equal(f.patches[0].payload.id,7);
 assert.match(f.patches[0].payload.description,/<p>/);
});
test('changed text and wrong author are blocked before mutation',async()=>{
 for(const opt of [{changed:true},{wrongAuthor:true}]){
  const f=fixture(opt),r=await reviseRobotAction({...f.options,mode:'execute'});
  assert.equal(r.status,'blocked');assert.equal(f.patches.length,0);
 }
});
test('uncertain update is never retried',async()=>{
 const f=fixture({fail:true}),r=await reviseRobotAction({...f.options,mode:'execute'});
 assert.equal(r.status,'uncertain');assert.equal(f.patches.length,1);
});
test('requires original correlation snapshot and never creates action zero',()=>{
 assert.throws(()=>revisedRobotText('Texto sem vínculo','101475','2026-12-01'));
});

test('a second request only reads the already corrected action',async()=>{
 const f=fixture();
 assert.equal((await reviseRobotAction({...f.options,mode:'execute'})).status,'updated');
 assert.equal((await reviseRobotAction({...f.options,mode:'execute'})).status,'already-correct');
 assert.equal(f.patches.length,1);
});

test('previous approved wording is eligible but retains the original variables',async()=>{
 const {priorApprovedRobotText}=await import('./robot-history-reformat.mjs');
 const previous=priorApprovedRobotText(snapshot,'101475','2026-12-01').html;
 const options={ticketId:'101475',day:'2026-12-01',snapshot,authorId:'1',readTicket:async()=>({id:101475,actions:[{id:7,type:1,createdDate:'2026-12-01T12:13:00Z',createdBy:{id:'1'},description:'',htmlDescription:previous,timeAppointments:[],attachments:[]}]}),patchAction:async()=>assert.fail('preview must not write')};
 const result=await reviseRobotAction(options);
 assert.equal(result.status,'ready');
 assert.match(result.text,/Passando para acompanharmos juntos/);
 assert.match(result.text,/29\/10\/2026 \(23 dias úteis\)/);
 assert.match(result.text,/17\/11\/2026 \(há 9 dias úteis\)/);
});
