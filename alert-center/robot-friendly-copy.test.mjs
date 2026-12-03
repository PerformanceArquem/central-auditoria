import test from 'node:test';
import assert from 'node:assert/strict';
import {robotOwnerMessage} from './robot-owner-message.mjs';
import {robotNotePresentation} from './robot-note-presentation.mjs';
import {expandedPlan} from './robot-expanded-plan.mjs';
const person={ownerTeam:'Testes (QA)',owner:{id:'1',businessName:'Lucas Vieira'}};
const render=(ticket,facts)=>robotNotePresentation(robotOwnerMessage(ticket,facts).replace(/Ticket Manager$/,'Alan — Qualidade | Ticket Manager')).visible;
test('queue preserves variables and approved friendly wording',()=>{
 const t=render(person,{dias_na_fila:9,data_entrada_fila:'2026-11-17'});
 assert.match(t,/Passando para acompanharmos juntos este chamado\. Vimos por aqui/);
 assert.match(t,/fila de Testes \(QA\) desde 17\/11\/2026 \(9 dias úteis\)/);
 assert.match(t,/Você consegue nos atualizar sobre como está o andamento por aí/);
 assert.match(t,/Obrigado pela parceria\.\n\nAbraços,\n\nAlan/);
});
test('combined queue and idle preserves both dates and one greeting',()=>{
 const t=render(person,{dias_na_fila:9,data_entrada_fila:'2026-11-17',dias_sem_registro:3,data_ultimo_registro:'2026-11-26'});
 assert.match(t,/Notamos que ele está na fila/);assert.match(t,/última atualização foi em 26\/11\/2026 \(há 3 dias úteis\)/);
 assert.match(t,/Você poderia compartilhar como está o status atual/);assert.equal(t.match(/Olá,/g).length,1);
});
test('no-record and overdue preserve dates and approved requests',()=>{
 const a=render(person,{sem_registro:true,data_abertura:'2026-11-01'});
 assert.match(a,/Dando uma olhada neste chamado/);assert.match(a,/aberto em 01\/11\/2026/);
 const t=render(person,{data_previsao_vencida:'2026-11-25'});
 assert.match(t,/previsão de solução venceu em 25\/11\/2026/);assert.match(t,/Como estão as coisas com essa demanda/);
});
test('customer followup and forecast complements retain verified values',()=>{
 const t=render(person,{aguardando_cliente:true,dias_sem_apontamento:4,data_ultimo_apontamento:'2026-11-25',previsao_distante:true,dias_ate_previsao:15,dias_previsao_uteis:true,data_previsao:'2026-12-22'});
 assert.match(t,/último apontamento foi feito em 25\/11\/2026 \(há 4 dias úteis\)/);
 assert.match(t,/Caso já tenha falado com ele/);assert.match(t,/22\/12\/2026 \(daqui a 15 dias úteis\)/);
 const a=render(person,{aguardando_cliente:true,sem_previsao:true});
 assert.match(a,/sem uma data de previsão/);assert.equal((a.match(/definir uma previsão/g)||[]).length,1);
});
const opts={now:'2026-12-01T12:00:00Z',today:'2026-12-01',holidays:[],complete:true};
const base={id:1,...person,status:'Em atendimento',baseStatus:'InAttendance',createdDate:'2026-12-01T12:00:00Z',actions:[{id:1,createdDate:'2026-12-01T12:00:00Z',type:1,createdBy:{id:'1',profileType:1},description:'Abertura',timeAppointments:[]}]};
test('preventive precedes closing without duplicate generic request',()=>{
 const t=robotNotePresentation(expandedPlan({...base,slaSolutionDate:'2026-12-01T18:00:00Z',slaSolutionDateIsPaused:false},opts).text).visible;
 assert.match(t,/Um lembrete rápido/);assert.ok(t.indexOf('Um lembrete rápido')<t.indexOf('Obrigado pela parceria.'));
 assert.equal((t.match(/Você consegue/g)||[]).length,1);
});
test('unassigned has team greeting and notice before request and closing',()=>{
 const t=robotNotePresentation(expandedPlan({...base,owner:null},opts).text).visible;
 assert.match(t,/^Olá, equipe! Tudo bem por aí\?/);
 assert.ok(t.indexOf('sem um responsável definido')<t.indexOf('Vocês conseguem'));
 assert.ok(t.indexOf('Vocês conseguem')<t.indexOf('Obrigado pela parceria.'));assert.equal(t.match(/Olá,/g).length,1);
});
test('48 hour text does not claim a direct manager notification happened',()=>{
 const t=robotNotePresentation(expandedPlan({...base,slaSolutionDate:'2026-11-27T12:00:00Z',slaSolutionDateIsPaused:false},opts).text).visible;
 assert.match(t,/sugerimos uma revisão conjunta com a gestão/);assert.doesNotMatch(t,/notificamos|também sinalizamos|CENTRAL-/);
});
