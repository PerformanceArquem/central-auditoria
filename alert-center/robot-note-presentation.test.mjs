import test from 'node:test';
import assert from 'node:assert/strict';
import {robotNotePresentation,comparableRobotText,isRobotCopy} from './robot-note-presentation.mjs';
import {robotMovideskTransport} from './robot-movidesk-transport.mjs';
const marker='CENTRAL-ROBOT-NOTE:123:2026-12-01';
test('all technical footer tokens are hidden and paragraphs survive',()=>{
 const p=robotNotePresentation('Olá, Letícia!\n\nTexto <teste>.\nSegundo ponto.\n\nAlan — Qualidade | Ticket Manager\nMensagem automática autorizada\n\nCENTRAL-ROBOT-ESCALATION-48H\n\n'+marker);
 assert.doesNotMatch(p.visible,/CENTRAL-|Mensagem automática/);
 assert.match(p.html,/<p>Olá, Letícia!<\/p><p>Texto &lt;teste&gt;\.<br>Segundo ponto\.<\/p>/);
 assert.ok(p.html.endsWith('<!--'+marker+'-->'));
 assert.doesNotMatch(p.html.replace(/<!--[\s\S]*?-->/g,''),/CENTRAL-/);
});
test('new signed copy and legacy markers are recognized as robot evidence',()=>{
 assert.equal(isRobotCopy('Alan — Qualidade | Ticket Manager'),true);
 assert.equal(isRobotCopy(marker),true);
 assert.equal(isRobotCopy('Resposta do cliente'),false);
});
test('HTML normalized readback preserves escaped content',()=>assert.equal(comparableRobotText('<p>A &lt; B &amp; C</p><!--hidden-->'),comparableRobotText('A < B & C')));
test('sanitized comments require a new internal action by the verified author with matching copy',async()=>{
 for(const [author,id,text,expected] of [['456',2,'Olá! <teste>',true],['999',2,'Olá! <teste>',false],['456',1,'Olá! <teste>',false],['456',2,'Outra mensagem',false]]){
  let written=false;
  const fetcher=async(_url,opts)=>{
   if(opts.method==='PATCH'){written=true;return {ok:true};}
   return {ok:true,json:async()=>({id:123,status:'Em atendimento',actions:written?[{id,type:1,createdBy:{id:author},description:text}]:[{id:1,type:1,description:'Abertura'}]})};
  };
  const write=robotMovideskTransport({token:'fake',agentId:'456',enabled:true,fetcher});
  assert.equal((await write({ticketId:'123',type:1,text:'Olá! <teste>\n\n'+marker,marker})).confirmed,expected);
 }
});

test('combined waiting and queue message has one greeting and one signature',async()=>{
 const {expandedPlan}=await import('./robot-expanded-plan.mjs');
 const t={id:123,ownerTeam:'Suporte',status:'Aguardando cliente',owner:{id:'42',businessName:'Maria Silva'},baseStatus:'Stopped',createdDate:'2026-11-01T12:00:00Z',slaSolutionDate:null,ownerHistories:[{ownerTeam:'Suporte',changedDate:'2026-11-01T12:00:00Z'}],actions:[{id:1,createdDate:'2026-11-01T12:00:00Z',type:1,createdBy:{id:'42',profileType:1},description:'Abertura',timeAppointments:[{date:'2026-11-02',workTime:'00:30:00',createdBy:{id:'42'}}]}]};
 const plan=expandedPlan(t,{now:'2026-12-01T12:00:00Z',today:'2026-12-01',holidays:[],complete:true});
 assert.ok(plan.rules.includes('customer-followup'));
 assert.equal(plan.text.match(/Olá,/g).length,1);
 assert.equal(plan.text.match(/Alan — Qualidade/g).length,1);
 assert.match(plan.text,/último apontamento/);
 assert.doesNotMatch(plan.text,/Mensagem automática autorizada/);
});
test('signed robot copy does not become human follow-up if comments are stripped',async()=>{
 const {verifiedFollowup}=await import('./robot-expanded-plan.mjs');
 const ticket={createdDate:'2026-11-01T12:00:00Z',actions:[{id:1,createdDate:'2026-11-01T12:00:00Z',description:'Abertura'},{id:2,createdDate:'2026-12-01T12:00:00Z',description:'Olá! Alan — Qualidade | Ticket Manager',type:1,createdBy:{id:'42',profileType:1}}]};
 assert.equal(verifiedFollowup(ticket,'2026-12-01',[]).sem_registro,true);
});
