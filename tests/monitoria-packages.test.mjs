import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../monitoria-packages.js',import.meta.url),'utf8');
const code=source.replace(/\}\)\(\);\s*$/,'globalThis.__testPeriods={periods,emailHtml,audioLink,finalReportPDF,groupRows,channelRows,reviewFingerprint,selectedRows,improvementStats};})();');
const sandbox={
 location:{origin:'https://central-auditoria-iota.vercel.app'},
 document:{readyState:'loading',addEventListener(){}},
 window:{},URL,Date,Number,String,Math,Array,Map,Set,encodeURIComponent,
};
vm.runInNewContext(code,sandbox,{timeout:3000});
const {periods,emailHtml,audioLink,finalReportPDF,groupRows,channelRows,reviewFingerprint,selectedRows,improvementStats}=sandbox.__testPeriods;
test('semanal é segunda a domingo, incluindo virada do ano',()=>{
 const x=periods('weekly','2026-01-01');
 assert.equal(x.from,'2025-12-29');assert.equal(x.to,'2026-01-04');
});
test('mensal respeita fevereiro em ano bissexto',()=>{
 const x=periods('monthly','2024-02-10');
 assert.equal(x.from,'2024-02-01');assert.equal(x.to,'2024-02-29');
});
test('anual percorre o ano civil completo',()=>{
 const x=periods('annual','2026-11-17');
 assert.equal(x.from,'2026-01-01');assert.equal(x.to,'2026-12-31');
});
test('prévia corporativa identifica avaliações provisórias sem incluí-las na média e escapa HTML',()=>{
 const rows=[
  {review_status:'approved',score_approved:92,monitored_at:'2026-11-17',
   collaborator_name:'<Pessoa>',reviewer_name:'Analista "Teste"',channel:'chat',source_id:'102205',critical_confirmed:false},
  {review_status:'provisional',score_approved:null,monitored_at:'2026-11-17',
   collaborator_name:'<Pessoa>',reviewer_name:'Outro',channel:'voice',source_id:'0000001'}
 ];
 const html=emailHtml(rows,periods('monthly','2026-11-17'));
 assert.match(html,/&lt;Pessoa&gt;/);
 assert.ok(!html.includes('<Pessoa>'));
 assert.ok(html.includes('0000001'));
 assert.match(html,/Provisória/);
 assert.match(html,/Pendente/);
 assert.match(html,/92\.00/);
 assert.match(html,/prévia sem envio automático/i);
});
test('link de áudio aponta ao módulo com login e não inclui token',()=>{
 const link=audioLink({channel:'voice',recording_kind:'outbound',source_id:'1234567',id:'123e4567-e89b-42d3-a456-426614174001'});
 const u=new URL(link);assert.equal(u.pathname,'/');
 assert.equal(u.searchParams.get('monitoria_voice'),'1234567');
 assert.equal(u.searchParams.get('kind'),'outbound');
 assert.equal(u.searchParams.get('review'),'123e4567-e89b-42d3-a456-426614174001');
 assert.equal(u.searchParams.has('token'),false);
 assert.equal(audioLink({channel:'voice',recording_kind:'outbound',source_id:'1%2Fother',id:'123e4567-e89b-42d3-a456-426614174001'}),null);
});
test('pacotes não fazem envio automático nem usam GmailApp',()=>{
 assert.ok(!/GmailApp|MailApp\.send|sendEmail\s*\(/.test(source));
 assert.match(source,/Extrato_/);
 assert.match(source,/NÃO garantem o chat integral/);
 assert.match(source,/\.pdf/);
 assert.match(source,/Notas_Monitoria\.xlsx/);
});

test('PDF final inclui monitor responsável, nota aprovada e link privado sem token',()=>{
 const operations=[];
 class MockPdf{
  setFillColor(...a){operations.push(['fill',...a])}
  rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}line(){}
  text(t){operations.push(['text',t])}
  textWithLink(label,x,y,options){operations.push(['link',label,options.url])}
  splitTextToSize(text){return [String(text)]}
  addPage(){operations.push(['newPage'])}
  setProperties(){}output(){return Uint8Array.from([37,80,68,70]).buffer}
 }
 sandbox.window.jspdf={jsPDF:MockPdf};
 const rows=[{
  review_status:'approved',score_approved:94,score_suggested:96,channel:'voice',
  monitored_at:'2026-11-17',source_id:'12345',recording_kind:'outbound',id:'123e4567-e89b-42d3-a456-426614174001',
  reviewer_name:'Analista Qualidade',collaborator_name:'Pessoa Exemplo',sector:'Suporte',
  critical_findings:[],critical_confirmed:false,reviewer_notes:'Revisada'
 }];
 const result=finalReportPDF(rows,periods('monthly','2026-11-17'));
 assert.ok(result instanceof ArrayBuffer);
 assert.ok(operations.some(o=>o[0]==='text'&&String(o[1]).includes('Analista Qualidade')));
 assert.ok(operations.some(o=>o[0]==='text'&&String(o[1]).includes('94')));
 assert.ok(operations.some(o=>o[0]==='link'&&o[2].includes('monitoria_voice=12345')));
 assert.ok(operations.every(o=>JSON.stringify(o).indexOf('Access-Token')<0));
});
test('pacote sempre possui relatório final em PDF e manifesto de integridade',()=>{
 assert.match(source,/Relatorio_Final_Monitoria\.pdf/);
 assert.match(source,/MANIFESTO_MONITORIA\.json/);
 assert.match(source,/chatFullHistoryValidated:false/);
 assert.match(source,/emailsSent:false/);
});

test('multi collaborator report groups keep individual evidence and names separate',()=>{
 const a={collaborator_name:'Agente A',source_id:'111',review_status:'approved',score_approved:90},b={collaborator_name:'Agente B',source_id:'222',review_status:'approved',score_approved:80};
 const groups=groupRows([a,b,{...a,source_id:'333'}]);assert.equal(groups.size,2);assert.equal(groups.get('Agente A').length,2);assert.equal(groups.get('Agente B').length,1);
 const html=emailHtml(groups.get('Agente A'),periods('monthly','2026-12-02'));assert.match(html,/111/);assert.match(html,/333/);assert.ok(!html.includes('Agente B'));assert.ok(!html.includes('222'));
 assert.match(source,/await writeIndividual\(folder,rows,rangeSnapshot\)/);
});

test('channel filter separates chat and voice without losing multiple collaborators',()=>{
 const rows=[{collaborator_name:'A',channel:'chat'},{collaborator_name:'B',channel:'chat'},{collaborator_name:'A',channel:'voice'}];
 assert.equal(channelRows(rows,'all').length,3);assert.equal(groupRows(channelRows(rows,'chat')).size,2);assert.equal(channelRows(rows,'voice').length,1);assert.equal(groupRows(channelRows(rows,'voice')).size,1);
});

test('package snapshot detects approval, exclusion, new review and changed evidence without depending on API order',()=>{
 const a={id:'a',collaborator_name:'Ana',channel:'chat',source_id:'123',review_status:'provisional',score_approved:null,criteria:[{id:'1',decision:'conforme'}]},b={...a,id:'b',collaborator_name:'Bruno',source_id:'456'};
 const original=reviewFingerprint([a,b]);assert.equal(reviewFingerprint([b,a]),original);
 assert.notEqual(reviewFingerprint([a]),original);assert.notEqual(reviewFingerprint([a,b,{...a,id:'c'}]),original);
 assert.notEqual(reviewFingerprint([{...a,review_status:'approved',score_approved:92},b]),original);
 assert.notEqual(reviewFingerprint([{...a,criteria:[{id:'1',decision:'parcial'}]},b]),original);
 assert.equal(selectedRows([a,b],new Set(['Ana'])).length,1);assert.equal(selectedRows([a,b],new Set(['Ana']))[0].id,'a');
});
test('package revalidates before preview, before export and before starting download',()=>{
 assert.match(source,/const fresh=await fetchPeriodRows\(range\)/);
 assert.match(source,/const rowsSnapshot=selectedRows\(await fetchPeriodRows\(rangeSnapshot\),chosen\)/);
 assert.match(source,/const latest=selectedRows\(await fetchPeriodRows\(rangeSnapshot\),chosen\)/);
 assert.ok(source.indexOf('const latest=selectedRows')<source.indexOf('a.download='));
 assert.match(source,/monitoria-reviews-changed/);
});

test('points of improvement count only approved partial and nonconforming criteria',()=>{
 const a={review_status:'approved',score_approved:90,criteria:[{id:'A',decision:'parcial',deducted:2},{id:'B',decision:'nao_conforme',deducted:5},{id:'C',decision:'nao_verificavel',deducted:10}]};
 const b={review_status:'provisional',score_suggested:10,criteria:[{id:'D',decision:'nao_conforme',deducted:90}]};
 const points=improvementStats([a,b]);assert.equal(points.length,2);assert.equal(points[0].id,'B');assert.equal(points[0].deduction,5);assert.equal(points[1].partial,1);
 assert.match(emailHtml([{...a,collaborator_name:'Ana'}],periods('monthly','2026-12-02')),/Pontos de melhoria/);
 assert.match(source,/Resumo_Geral_Monitorias\.xlsx/);
});


test('each complete evaluation starts on its own page and keeps all 13 criteria together',()=>{
 const operations=[];let page=1;
 class Pdf{setFillColor(){}rect(){}setTextColor(){}setFontSize(){}setFont(){}setDrawColor(){}line(){}setProperties(){}output(){return new ArrayBuffer(0)}addPage(){page++;}splitTextToSize(t){return [String(t)]}text(t){operations.push({page,text:String(t)})}}
 sandbox.window.jspdf={jsPDF:Pdf};finalReportPDF([{collaborator_name:'Pessoa',reviewer_name:'Qualidade',monitored_at:'2026-12-02',channel:'chat',source_id:'123',review_status:'approved',score_approved:100,score_suggested:100,criteria:Array.from({length:13},(_,i)=>({id:'R'+String(i+1).padStart(2,'0'),decision:'nao_verificavel',deducted:0}))}],periods('weekly','2026-12-03'));
 const criteria=operations.filter(o=>/^R\d{2} -/.test(o.text));assert.equal(criteria.length,13);assert(criteria.every(o=>o.page===2));assert(operations.some(o=>o.text.includes('Data: 02/12/2026')));
});
