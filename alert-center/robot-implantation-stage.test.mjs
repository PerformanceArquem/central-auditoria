import test from 'node:test';
import assert from 'node:assert/strict';
import {implantationStageFacts} from './robot-implantation-stage.mjs';
import {expandedPlan} from './robot-expanded-plan.mjs';
import {robotNotePresentation} from './robot-note-presentation.mjs';
const opt={now:'2026-12-03T12:12:00Z',today:'2026-12-03',holidays:[],complete:true};
const act=(id,createdDate,description,profileType=1)=>({id,createdDate,description,type:1,createdBy:{id:'42',profileType}});
const base={id:102429,ownerTeam:'Implantação',owner:{id:'42',businessName:'Pessoa teste'},status:'Capacitação',baseStatus:'InAttendance',createdDate:'2026-11-16T14:28:10Z',slaSolutionDate:'2026-12-18T21:00:00Z',slaSolutionDateIsPaused:false,ownerHistories:[{ownerTeam:'Implantação',changedDate:'2026-11-23T12:00:00Z'}],statusHistories:[{status:'Fila',changedDate:'2026-11-23T12:00:00Z'},{status:'Capacitação',changedDate:'2026-11-30T14:00:00Z'}],actions:[act(1,'2026-11-16T14:28:10Z','Abertura')]};
test('three working days in current stage produce specific text, never a queue allegation',()=>{
 for(const stage of ['Acompanhamento','Capacitação','Em Análise','Entrevista/Contato','Habilitar Produto','Homologação']){
  const t={...base,status:stage,statusHistories:[base.statusHistories[0],{status:stage,changedDate:'2026-11-30T14:00:00Z'}]};
  const r=expandedPlan(t,opt);assert.deepEqual(r.rules,['idle-implantation-stage']);assert.ok(r.text.includes(stage));assert.doesNotMatch(r.text,/na fila/);assert.match(robotNotePresentation(r.text).visible,/3 dias úteis/);
 }
});
test('recent stage entry, human update or holiday prevents idle-stage note',()=>{
 for(const t of [{...base,statusHistories:[base.statusHistories[0],{status:'Capacitação',changedDate:'2026-12-02T20:35:17Z'}]},{...base,actions:[...base.actions,act(2,'2026-12-02T20:35:19Z','Atualização')]}])assert.equal(expandedPlan(t,opt),null);
 assert.equal(expandedPlan(base,{...opt,holidays:['2026-12-01']}),null);
});
test('robot and customer messages do not count as human followup',()=>{
 const t={...base,actions:[...base.actions,act(2,'2026-12-02T20:35:19Z','CENTRAL-ROBOT-NOTE:102429:2026-12-02'),act(3,'2026-12-02T21:00:00Z','Retorno',2)]};
 assert.equal(implantationStageFacts(t,opt).reason,'idle-stage');
});
test('missing or mismatched histories suppress idle-stage but not overdue active SLA',()=>{
 for(const t of [{...base,statusHistories:[]},{...base,status:'Homologação'},{...base,ownerHistories:[]}]){
  assert.equal(expandedPlan(t,opt),null);
  const late=expandedPlan({...t,slaSolutionDate:'2026-12-02T12:00:00Z'},opt);assert.deepEqual(late.rules,['overdue']);
 }
});
test('new sector entry resets stage clock; unknown statuses do not use generic idle rule',()=>{
 assert.equal(expandedPlan({...base,ownerHistories:[{ownerTeam:'Suporte',changedDate:'2026-11-23T12:00:00Z'},{ownerTeam:'Implantação',changedDate:'2026-12-02T12:00:00Z'}]},opt),null);
 assert.equal(expandedPlan({...base,status:'Agendado'},opt),null);
});
test('Fila still requires verified status history and independent queue age',()=>{
 const t={...base,status:'Fila',statusHistories:[base.statusHistories[0]]};assert.deepEqual(expandedPlan(t,opt).rules,['aged-queue']);
});
