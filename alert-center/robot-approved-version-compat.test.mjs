import test from 'node:test';
import assert from 'node:assert/strict';
import {reviseRobotAction,priorQueueRobotText} from './robot-history-reformat.mjs';
test('previous queue presentation can be revised without altering its variables',async()=>{
 const snapshot='Olá, Lucas! Tudo bem?\n\nVimos que este chamado está na fila de Testes (QA) há 9 dias, desde 17/11/2026.\n\nAlan — Qualidade | Ticket Manager\nMensagem automática autorizada\n\nCENTRAL-ROBOT-NOTE:123:2026-12-01';
 const previous=priorQueueRobotText(snapshot,'123','2026-12-01').html;
 assert.match(previous,/Durante nosso acompanhamento/);
 const result=await reviseRobotAction({ticketId:'123',day:'2026-12-01',snapshot,authorId:'1',mode:'preview',readTicket:async()=>({id:123,actions:[{id:7,type:1,createdBy:{id:'1'},createdDate:'2026-12-01T12:00:00Z',description:'',htmlDescription:previous,timeAppointments:[],attachments:[]}]}),patchAction:async()=>assert.fail('preview must not write')});
 assert.equal(result.status,'ready');
 assert.match(result.text,/Passando para acompanharmos juntos/);
 assert.match(result.text,/17\/11\/2026 \(9 dias úteis\)/);
});
