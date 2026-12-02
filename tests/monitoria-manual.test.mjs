import assert from 'node:assert/strict';
import {calculate,RULES} from '../monitoria-manual.js';
import {prepareReview} from '../lib/monitoria-review-validation.js';
const base={requestId:'11111111-1111-4111-8111-111111111111',sourceId:'1234',sector:'Suporte',collaborator:'Teste',reviewer:'Qualidade',monitoredAt:'2026-12-02',evidenceAcknowledged:true};
let count=0;
for(const channel of ['chat','voice']){
 const all=RULES.filter(r=>r[channel].points!==null).map(r=>({id:r.id,decision:'conforme',evidence:'Registro conferido'}));
 const check=(obs,critical=[])=>{const a=calculate(channel,obs,critical);const r=prepareReview({...base,channel,evidenceScope:channel==='voice'?'voice_transcript':'manual',analysis:a},base.requestId);assert.equal(r.score_suggested,a.scoreSuggestion);count++;return a;};
 assert.equal(check(all).scoreSuggestion,100);
 assert.equal(check(all.map(o=>({...o,decision:'nao_conforme'}))).scoreSuggestion,0);
 assert.equal(check(all.map(o=>({...o,decision:'nao_aplicavel'}))).scoreSuggestion,100);
 assert.equal(check([]).incomplete,true);
 for(const r of RULES.filter(r=>r[channel].points!==null)){
  const obs=all.map(o=>o.id===r.id?{...o,decision:'nao_conforme'}:o);
  assert.equal(check(obs).scoreSuggestion,100-r[channel].points);
  if(r[channel].partial!==null)assert.equal(check(all.map(o=>o.id===r.id?{...o,decision:'parcial'}:o)).scoreSuggestion,100-r[channel].partial);
  else assert.throws(()=>calculate(channel,all.map(o=>o.id===r.id?{...o,decision:'parcial'}:o)));
 }
 assert.equal(check(all,[{code:'Z1',suspected:true,evidence:'Ocorrência conferida'}]).scoreSuggestion,0);
 const a=calculate(channel,all);a.scoreSuggestion=75;
 assert.throws(()=>prepareReview({...base,channel,evidenceScope:channel==='voice'?'voice_transcript':'manual',analysis:a},base.requestId));
 const bad=calculate(channel,all.map((o,i)=>i===0?{...o,decision:'nao_conforme',evidence:''}:o));
 assert.throws(()=>prepareReview({...base,channel,evidenceScope:channel==='voice'?'voice_transcript':'manual',analysis:bad},base.requestId));
}
assert.equal(calculate('voice',[]).criteria.some(r=>r.id==='R01'),false);
assert.throws(()=>calculate('invalid',[]));
console.log(count+' cenários de cálculo conferidos contra a validação do servidor; canais, parcial, evidências e adulteração verificados.');
