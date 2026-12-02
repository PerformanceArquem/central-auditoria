import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const review={id:'12345678-1234-4234-8234-123456789abc',source_id:'123456',collaborator_name:'Agente Teste',reviewer_name:'Avaliador Teste',monitored_at:'2026-12-02',sector:'Suporte',channel:'chat',review_status:'approved',score_approved:95,score_suggested:95,critical_confirmed:false,evidence_acknowledged:true,reviewer_notes:'Parecer de teste',criteria:[{id:'R01',decision:'nao_conforme',deducted:5,evidence:'Evidência de teste',reason:'Justificativa de teste'}],critical_findings:[{code:'Z1',suspected:false,reviewed:true,evidence:'Conferido',reason:'Justificativa do fator'}]};
const period={from:'2026-12-01',to:'2026-12-31',label:'Mensal'};
function context(){const XLSX={utils:{book_new:()=>({Sheets:{},SheetNames:[]}),aoa_to_sheet:rows=>({rows}),book_append_sheet:(b,s,n)=>{b.Sheets[n]=s;b.SheetNames.push(n)}},write:b=>b};return vm.createContext({window:{XLSX},XLSX,document:{readyState:'loading',addEventListener(){}},location:{origin:'https://example.test'},URL,Map,Date,Number,console});}
test('form blocks missing metadata and preserves all manual fields',async()=>{
 const ctx=context();
 // Substitute only the XML styling/download boundary, keeping the actual workbook assembly.
 vm.runInContext(read('monitoria-official-export.js').replace('const blob=await polishWorkbook(wb);','const blob=wb;'),ctx);
 const make=ctx.window.monitoriaOfficialExcel,analysis={criteria:review.criteria,critical:review.critical_findings,scoreSuggestion:95,version:'manual',totalCriteria:1,verifiedCriteria:1};
 await assert.rejects(()=>make({analysis,download:false}),/Preencha agente avaliado/);
 const {blob,filename}=await make({analysis,download:false,channel:'chat',collaborator:review.collaborator_name,reviewer:review.reviewer_name,sourceId:review.source_id,monitoredAt:review.monitored_at});
 const rows=blob.Sheets.Monitoria.rows;
 assert.equal(rows[3][1],review.collaborator_name);assert.equal(rows[4][1],review.reviewer_name);assert.equal(rows[5][1],review.source_id);assert.equal(rows[6][1],review.monitored_at);
 assert.equal(rows[21][11],'Justificativa de teste');assert.equal(rows[12][11],'Justificativa do fator');assert(!/\\bIA\\b|Gemini/i.test(JSON.stringify(blob)));assert(!filename.includes('_IA_'));
});
test('corporate email and consolidated workbook retain manual decisions, notes, links and provisional status',()=>{
 const ctx=context();vm.runInContext(read('monitoria-packages.js').replace(/\}\)\(\);\s*$/,'window.reportTest={emailHtml,workbook};})();'),ctx);
 const {emailHtml,workbook}=ctx.window.reportTest;
 const rows=[review,{...review,id:'22345678-1234-4234-8234-123456789abc',review_status:'provisional',score_approved:null,score_suggested:0}];
 const html=emailHtml(rows,period);
 for(const expected of [review.collaborator_name,review.reviewer_name,review.source_id,'Justificativa de teste','Justificativa do fator','Parecer de teste','Provisória','95.00','monitoria_pdf='])assert(html.includes(expected),expected);
 assert(!/\\bIA\\b|Gemini/i.test(html));
 const book=workbook(rows);assert.equal(book.Sheets.Notas.rows.length,3);assert(book.Sheets.Critérios.rows[1].includes('Justificativa de teste'));assert(book.Sheets['Fatores zeradores'].rows[1].includes('Justificativa do fator'));assert(!/\\bIA\\b|Gemini/i.test(JSON.stringify(book)));
});

test('block performance excludes provisional, pending and not applicable criteria',()=>{
 const ctx=context();vm.runInContext(read('monitoria-packages.js').replace(/\}\)\(\);\s*$/,"labels={rules:new Map([['R01',{id:'R01',block:1,chat:{points:5}}],['R02',{id:'R02',block:1,chat:{points:5}}],['R03',{id:'R03',block:1,chat:{points:5}}],['R04',{id:'R04',block:1,chat:{points:10}}]] )};window.reportTest={blockStats,emailHtml};})();"),ctx);
 const approved={...review,criteria:[{id:'R01',decision:'conforme',deducted:0},{id:'R02',decision:'nao_conforme',deducted:5},{id:'R03',decision:'nao_aplicavel',deducted:0},{id:'R04',decision:'nao_verificavel',deducted:0}]};
 const provisional={...approved,review_status:'provisional',score_approved:null,criteria:[{id:'R01',decision:'nao_conforme',deducted:5}]};
 const b=ctx.window.reportTest.blockStats([approved,provisional]);assert.equal(b[0].percent,50);assert.equal(b[0].possible,10);assert.equal(b[0].verified,2);assert.equal(b[0].pending,1);assert.equal(b[0].notApplicable,1);assert.equal(b[1].percent,null);assert(ctx.window.reportTest.emailHtml([approved,provisional],period).includes('50,0%'));
});
