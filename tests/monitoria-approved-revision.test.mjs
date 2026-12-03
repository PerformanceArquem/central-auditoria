import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareApprovedRevision} from '../lib/monitoria-approved-revision.js';
const actor='12345678-1234-4234-8234-123456789012';
const fixture=()=>({
 review_status:'approved',channel:'chat',client_request_id:actor,source_id:'123',
 sector:'Suporte',collaborator_name:'Teste',reviewer_name:'Qualidade',monitored_at:'2026-12-03',
 evidence_scope:'manual',evidence_acknowledged:true,ruleset_version:'monitoria-suporte-2026-11-17',
 score_approved:87.5,critical_suspected:false,critical_confirmed:false,critical_findings:[],
 criteria:Array.from({length:13},(_,i)=>({id:'R'+String(i+1).padStart(2,'0'),decision:'conforme',evidence:'',reason:''}))
});
test('revision recalculates from official rubric and ignores submitted score',()=>{
 const review=fixture();const criteria=structuredClone(review.criteria);
 criteria[8]={...criteria[8],decision:'nao_conforme',evidence:'Trecho de teste'};
 const result=prepareApprovedRevision(review,{reason:'Revisão',criteria,score:100},actor);
 assert.equal(result.scoreApproved,95);assert.equal(result.scoreSuggested,95);
 assert.equal(result.criteria[8].deducted,5);
});
test('notes-only change preserves approved score',()=>{
 const review=fixture();assert.equal(prepareApprovedRevision(review,{reason:'Observação',criteria:review.criteria,notes:'Teste'},actor).scoreApproved,87.5);
});
test('requires reason and evidence for deductions',()=>{
 const review=fixture();assert.throws(()=>prepareApprovedRevision(review,{reason:' ',criteria:review.criteria},actor),/justificativa/);
 const criteria=structuredClone(review.criteria);criteria[8].decision='nao_conforme';
 assert.throws(()=>prepareApprovedRevision(review,{reason:'Revisão',criteria},actor),/sem evidência/);
});
test('confirmed critical assessment remains zero',()=>{
 const review=fixture();review.critical_suspected=true;review.critical_confirmed=true;review.critical_findings=[{code:'Z1',suspected:true,evidence:'Teste'}];
 assert.equal(prepareApprovedRevision(review,{reason:'Revisão',criteria:review.criteria},actor).scoreApproved,0);
});
test('rejects provisional assessment',()=>{
 const review=fixture();review.review_status='provisional';assert.throws(()=>prepareApprovedRevision(review,{reason:'Teste',criteria:review.criteria},actor),/aprovada/);
});
