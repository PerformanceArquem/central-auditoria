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
