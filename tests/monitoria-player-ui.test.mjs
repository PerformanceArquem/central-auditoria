import test from 'node:test';
import assert from 'node:assert/strict';
import {mountSelection} from '../monitoria-selection.js';
class Node {
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.events={};this.attrs={};this.value='';this.textContent='';this.paused=true;this.playCalls=0;}
 append(...ns){for(const n of ns){if(n.parent)n.parent.children=n.parent.children.filter(x=>x!==n);n.parent=this;this.children.push(n);if(n.tag==='option'&&this.tag==='select'&&!this.value)this.value=n.value;}}
 before(n){const p=this.parent;if(n.parent)n.parent.children=n.parent.children.filter(x=>x!==n);n.parent=p;p.children.splice(p.children.indexOf(this),0,n);}
 replaceChildren(...ns){this.children.forEach(n=>n.parent=null);this.children=[];this.append(...ns);}
 setAttribute(k,v){this.attrs[k]=v;} getAttribute(k){return k==='src'?this.src:this.attrs[k];} removeAttribute(k){if(k==='src')delete this.src;else delete this.attrs[k];}
 addEventListener(k,v){(this.events[k]??=[]).push(v);} load(){} pause(){this.paused=true;}
 async play(){this.playCalls++;this.paused=false;} scrollIntoView(){}
}
const walk=n=>[n,...n.children.flatMap(walk)];
test('manual voice search displays Play in each result and moves actual audio into selected row',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};
 try {
 const host=new Node('div'),anchor=new Node('div');host.append(anchor);
 globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};
 globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};
 const requests=[];globalThis.fetch=async url=>{requests.push(String(url));const q=new URL(url,'https://example.test').searchParams;
 if(q.get('action')==='calls')return {ok:true,json:async()=>({ok:true,calls:[{id:'123',kind:'outbound',direction:'Saída',durationSeconds:30,started:'2026-12-02'}]})};
 return {ok:true,headers:{get:()=> 'application/json'},json:async()=>({ok:true,mode:'provider_audio',audioUrl:'https://voice-app.zenvia.com/rec?test=1'})};};
 mountSelection(anchor,async()=>{});
 await walk(host).find(n=>n.textContent==='Buscar ligações por data').onclick();
 const play=walk(host).find(n=>n.textContent==='▶ Play / Ouvir ligação');assert.ok(play);const row=play.parent;
 await play.onclick();
 const audio=walk(row).find(n=>n.id==='monSelectionAudio');assert.ok(audio);assert.equal(audio.controls,true);assert.equal(audio.playCalls,1);assert.match(audio.src,/voice-app\.zenvia\.com/);
 assert.ok(walk(row).some(n=>n.textContent==='Avaliar ligação'));assert.ok(requests.some(r=>r.includes('playback=direct')));
 }finally{Object.assign(globalThis,saved);}
});

test('collaborator list can be loaded, and manual name permits chat search when lookup fails',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};
 try{
  const host=new Node('div'),anchor=new Node('div');host.append(anchor);
  globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};
  globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};
  let fail=false;const requests=[],opened=[];
  globalThis.fetch=async url=>{const q=new URL(url,'https://example.test').searchParams;requests.push(q);if(q.get('mode')==='people')return {ok:!fail,json:async()=>fail?{ok:false,error:'Cadastro indisponível'}:{ok:true,people:[{name:'Ana'},{name:'Bruno'}]}};return {ok:true,json:async()=>({ok:true,people:[{name:q.get('collaborator'),chatCandidates:[{ticketId:'456',date:'2026-12-03'}]}]})};};
  mountSelection(anchor,async sample=>opened.push(sample));
  const find=t=>walk(host).find(n=>n.textContent===t),input=t=>walk(host).find(n=>n.attrs['aria-label']===t);
  await find('Atualizar colaboradores').onclick();assert.ok(input('Colaborador para monitoria').children.some(n=>n.value==='Ana'));
  input('Colaborador para monitoria').value='Ana';for(const h of input('Colaborador para monitoria').events.change)h();await find('Buscar chats por data').onclick();assert.equal(requests.at(-1).get('collaborator'),'Ana');await find('Abrir chat').onclick();assert.equal(opened.at(-1).name,'Ana');
  fail=true;await find('Atualizar colaboradores').onclick();const field=input('Ou digite o nome do colaborador');field.value='Bruno';for(const h of field.events.input)h();await find('Buscar chats por data').onclick();assert.equal(requests.at(-1).get('collaborator'),'Bruno');assert.ok(walk(host).some(n=>n.textContent.startsWith('Falha no cadastro:')));await find('Abrir chat').onclick();assert.equal(opened.at(-1).name,'Bruno');
 }finally{Object.assign(globalThis,saved);}
});

test('all collaborators uses individually verified chat queries and retains identity in each evaluation',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};
 try{
  const host=new Node('div'),anchor=new Node('div');host.append(anchor);
  globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};
  globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};
  const requests=[],opened=[];
  globalThis.fetch=async url=>{const q=new URL(url,'https://example.test').searchParams;requests.push(q);if(q.get('mode')==='people')return {ok:true,json:async()=>({ok:true,people:[{name:'Ana'},{name:'Bruno'}]})};const name=q.get('collaborator'),sample={ticketId:name==='Ana'?'111':'222',date:'2026-12-03'};return {ok:true,json:async()=>({ok:true,people:[{name,chatCandidate:sample,chatCandidates:[sample]}]})};};
  mountSelection(anchor,async sample=>opened.push(sample));
  const find=t=>walk(host).find(n=>n.textContent===t),input=t=>walk(host).find(n=>n.attrs['aria-label']===t);
  await find('Atualizar colaboradores').onclick();const picker=input('Colaborador para monitoria'),all=picker.children.find(n=>n.textContent==='Selecionar todos (2)');assert.ok(all);picker.value=all.value;picker.onchange();for(const h of picker.events.change)h();
  input('Canal de atendimento').value='chat';await find('Buscar chats por data').onclick();assert.deepEqual(requests.filter(q=>q.get('mode')==='list').map(q=>q.get('collaborator')),['Ana','Bruno']);
  const open=walk(host).filter(n=>n.textContent==='Abrir chat');assert.equal(open.length,2);await open[0].onclick();await open[1].onclick();assert.deepEqual(opened.map(x=>[x.name,x.sample.ticketId]),[['Ana','111'],['Bruno','222']]);
  await find('Sortear atendimento').onclick();assert.equal(walk(host).filter(n=>n.textContent==='Abrir chat').length,2);
  input('Canal de atendimento').value='voice';await find('Sortear atendimento').onclick();assert.ok(walk(host).some(n=>n.textContent.includes('Sorteio coletivo de voz exige vínculos')));assert.ok(!requests.some(q=>q.get('collaborator')===all.value));
 }finally{Object.assign(globalThis,saved);}
});
