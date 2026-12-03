import test from 'node:test';
import assert from 'node:assert/strict';
import {makeChatPdf} from '../monitoria-chat-pdf.js';
class FakePDF {
 constructor(){this.internal={pageSize:{getWidth:()=>210,getHeight:()=>297}};this.pages=1;this.rects=[];this.texts=[];this.fill=[];}
 setFillColor(...v){this.fill=v;} rect(){} setTextColor(){} setFont(){} setFontSize(){} setDrawColor(){}
 text(v,x,y){this.texts.push({v,x,y});assert(y>=0&&y<=297);}
 splitTextToSize(v,w){return String(v).split('\n').flatMap(line=>line.match(new RegExp('.{1,'+Math.max(1,Math.floor(w/2))+'}','g'))||['']);}
 roundedRect(x,y,w,h){this.rects.push({x,y,w,h,fill:this.fill});assert(y+h<=278);assert(x>=14-0.01&&x+w<=196.01);}
 addPage(){this.pages++;} getNumberOfPages(){return this.pages;} setPage(){}
}
test('chat PDF separates participants and paginates long messages',()=>{globalThis.window={jspdf:{jsPDF:FakePDF}};const doc=makeChatPdf({ticket:'123',collaborator:'Agente Teste',reviewer:'Avaliador Teste',messages:[{sender:'Cliente',at:'2026-12-02T20:30:00Z',participantRole:'customer',text:'Pergunta'},{sender:'Agente',at:'2026-12-02T20:31:00Z',participantRole:'agent',text:'Resposta '.repeat(1500)},{sender:'Outro',participantRole:'unknown',text:'Registro'}]});assert(doc.pages>1);assert(doc.rects.some(r=>r.x===14&&r.fill.join()==='255,255,255'));assert(doc.rects.some(r=>r.x>14&&r.fill.join()==='198,228,202'));assert(doc.rects.some(r=>r.fill.join()==='237,240,243'));assert(doc.texts.some(t=>String(t.v).includes('17:30')));assert(doc.texts.some(t=>String(t.v).includes('continuação')));});
test('empty evidence cannot generate misleading chat PDF',()=>{globalThis.window={jspdf:{jsPDF:FakePDF}};assert.throws(()=>makeChatPdf({ticket:'123',messages:[]}),/Não há interações/);});


test('unsupported Unicode is represented explicitly instead of broken PDF glyphs',()=>{
 globalThis.window={jspdf:{jsPDF:FakePDF}};const doc=makeChatPdf({ticket:'123',messages:[{text:'Olá 😊 — até amanhã',sender:'Agente 👋',participantRole:'agent'}]});const text=doc.texts.map(t=>String(t.v)).join(' ');assert(text.includes('[U+1F60A]'));assert(text.includes('[U+1F44B]'));assert(!text.includes('😊'));assert(text.includes('Olá'));assert(text.includes('amanhã'));
});
