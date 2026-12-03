import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveReviewChatPdf} from '../monitoria-evidence-download.js';
const id='12345678-1234-4234-8234-123456789abc';
const review={id,channel:'chat',source_id:'102677',collaborator_name:'Pessoa',reviewer_name:'Qualidade',monitored_at:'2026-12-02',score_approved:100};
class PDF{
 constructor(){this.internal={pageSize:{getWidth:()=>210,getHeight:()=>297}};this.lines=[];this.pages=1;}
 setFillColor(){}rect(){}setTextColor(){}setFont(){}setFontSize(){}setDrawColor(){}roundedRect(){}setPage(){}
 text(s){this.lines.push(s);}splitTextToSize(s){return String(s).split('\n');}addPage(){this.pages++;}getNumberOfPages(){return this.pages;}
 output(){return new Blob(['%PDF-mock\n'+this.lines.join('\n')],{type:'application/pdf'});}
}
async function run(options={},action=resolveReviewChatPdf){
 const savedFetch=globalThis.fetch,savedWindow=globalThis.window;const calls=[];
 globalThis.window={tmAuth:{getSession:async()=>options.noSession?null:{access_token:'private-session'}},jspdf:{jsPDF:PDF}};
 globalThis.fetch=async(url,init)=>{calls.push({url,init});assert.equal(init.headers.Authorization,'Bearer private-session');assert.equal(init.cache,'no-store');
  if(url.includes('kind=chatPdf'))return options.stored?new Response('%PDF-mock',{headers:{'content-type':'application/pdf'}}):Response.json({error:'Indisponível',code:options.code??'CHAT_PDF_NOT_STORED',review:options.review??review},{status:options.status??404});
  assert(url.includes('ticketId=102677'));return Response.json({messages:[{text:'Conversa de teste 😊',sender:'Pessoa',participantRole:'agent'}],...options.evidence},{status:options.evidenceStatus??200});
 };
 try{return {result:await action(id),calls};}finally{globalThis.fetch=savedFetch;globalThis.window=savedWindow;}
}
test('stored PDF is preferred without querying current ticket',async()=>{const {result,calls}=await run({stored:true});assert.equal(result.stored,true);assert.equal(calls.length,1);});
test('missing snapshot generates a labelled current extract, with no upload or review mutation',async()=>{
 const {result,calls}=await run();assert.equal(result.stored,false);assert.equal(result.interactions,1);const text=await result.blob.text();assert(text.includes('Não é uma cópia armazenada'));assert(text.includes('[U+1F60A]'));assert.equal(calls.length,2);assert(calls.every(c=>!c.init.method||c.init.method==='GET'));
});
test('authentication, permission and unexpected storage failures never fall back',async()=>{
 for(const options of [{noSession:true},{status:403},{status:503},{code:'OTHER'},{review:{...review,id:'22345678-1234-4234-8234-123456789abc'}}])await assert.rejects(()=>run(options));
});
test('partial or empty evidence cannot become a complete-looking PDF',async()=>{
 for(const evidence of [{partial:true},{messages:[]}])await assert.rejects(()=>run({evidence}),/Extrato incompleto/);
 await assert.rejects(()=>run({evidenceStatus:403}));
});
