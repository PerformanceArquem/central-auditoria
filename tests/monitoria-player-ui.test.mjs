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
const click=async n=>{assert.ok(n,'expected clickable element');const handlers=n.events?.click||[];if(handlers.length){for(const handler of handlers)await handler({preventDefault(){}});return;}if(typeof n.onclick==='function')await n.onclick();};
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
  await click(find('Atualizar colaboradores'));assert.ok(input('Colaborador para monitoria').children.some(n=>n.value==='Ana'));
  input('Colaborador para monitoria').value='Ana';for(const h of input('Colaborador para monitoria').events.change)h();await find('Buscar chats por data').onclick();assert.equal(requests.at(-1).get('collaborator'),'Ana');await find('Abrir chat').onclick();assert.equal(opened.at(-1).name,'Ana');
  fail=true;await click(find('Atualizar colaboradores'));const field=input('Ou digite o nome do colaborador');field.value='Bruno';for(const h of field.events.input)h();await find('Buscar chats por data').onclick();assert.equal(requests.at(-1).get('collaborator'),'Bruno');assert.ok(walk(host).some(n=>n.textContent.startsWith('Falha ao atualizar colaboradores:')));await find('Abrir chat').onclick();assert.equal(opened.at(-1).name,'Bruno');
 }finally{Object.assign(globalThis,saved);}
});

test('select all, individual checkboxes, chat sorting and search keep the correct collaborator and channel',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};
 try{
 const host=new Node('div'),anchor=new Node('div');host.append(anchor);globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};
 const requests=[],opened=[],ids={Ana:'111',Bruno:'222',Carla:'333'};
 globalThis.fetch=async url=>{const q=new URL(url,'https://example.test').searchParams;requests.push(q);if(q.get('mode')==='people')return {ok:true,json:async()=>({ok:true,people:Object.keys(ids).map(name=>({name}))})};const name=q.get('collaborator'),sample={ticketId:ids[name],date:'2026-12-03'};return {ok:true,json:async()=>({ok:true,people:[{name,chatCandidate:sample,chatCandidates:[sample]}]})};};
 mountSelection(anchor,async s=>opened.push(s));const find=t=>walk(host).find(n=>n.textContent===t),input=t=>walk(host).find(n=>n.attrs['aria-label']===t);
 await click(find('Atualizar colaboradores'));find('Selecionar todos').onclick();assert.ok(find('3 selecionados'));assert.ok(input('Selecionar Ana').checked);input('Canal de atendimento').value='chat';
 await find('Sortear atendimento').onclick();assert.deepEqual(requests.filter(q=>q.get('collaborator')).map(q=>q.get('collaborator')).sort(),Object.keys(ids));assert.ok(requests.every(q=>q.get('monitoria')==='candidates'));
 assert.ok(find('Chat sorteado · Ana'));assert.ok(find('Chat sorteado · Carla'));for(const b of walk(host).filter(n=>n.textContent==='Abrir chat'))await b.onclick();assert.deepEqual(opened.map(x=>[x.name,x.sample.ticketId]),[['Ana','111'],['Bruno','222'],['Carla','333']]);
 const check=input('Selecionar Bruno');check.checked=false;for(const h of check.events.change)h();assert.ok(find('2 selecionados'));await find('Buscar chats por data').onclick();assert.ok(find('Chat disponível · Ana'));assert.ok(!find('Chat disponível · Bruno'));assert.ok(find('Chat disponível · Carla'));
 find('Limpar seleção').onclick();assert.ok(find('0 selecionados'));assert.ok(!input('Selecionar Ana').checked);
 }finally{Object.assign(globalThis,saved);}
});
test('voice date search sends a separate collaborator filter and preserves each identity',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};try{
 const host=new Node('div'),anchor=new Node('div');host.append(anchor);globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};const opened=[];
 globalThis.fetch=async url=>{const q=new URL(url,'https://example.test').searchParams;return {ok:true,json:async()=>q.get('mode')==='people'?{ok:true,people:[{name:'Ana'},{name:'Bruno'}]}:{ok:true,calls:[{id:q.get('collaborator')==='Ana'?'123':'456',kind:'inbound',direction:'Entrada',started:'2026-12-03',durationSeconds:30}]}}};
 mountSelection(anchor,async s=>opened.push(s));const find=t=>walk(host).find(n=>n.textContent===t);await click(find('Atualizar colaboradores'));find('Selecionar todos').onclick();await find('Buscar ligações por data').onclick();for(const label of ['Ligação disponível — Ana','Ligação disponível — Bruno']){const row=find(label).parent;await walk(row).find(n=>n.textContent==='Avaliar ligação').onclick();}assert.deepEqual(opened.map(x=>[x.name,x.sample.id]),[['Ana','123'],['Bruno','456']]);
 }finally{Object.assign(globalThis,saved);}
});

test('selected voice lookup advances past empty filtered pages and never falls back to general calls',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch};
 try{
 const host=new Node('div'),anchor=new Node('div');host.append(anchor);
 globalThis.document={createElement:t=>new Node(t),getElementById:id=>walk(host).find(n=>n.id===id)};
 globalThis.window={tmAuth:{getSession:async()=>({access_token:'test'})}};
 const requests=[];let missing=false;
 globalThis.fetch=async url=>{
  const q=new URL(url,'https://example.test').searchParams;requests.push(q);
  if(q.get('mode')==='people')return {ok:true,json:async()=>({ok:true,people:[{name:'Bruno'}]})};
  assert.equal(q.get('collaborator'),'Bruno');
  const page=Number(q.get('page'));
  return {ok:true,json:async()=>missing?{ok:true,calls:[],reason:'Nenhum ramal vinculado com segurança a este colaborador'}:{ok:true,calls:page===2?[{id:'999',kind:'inbound',durationSeconds:30,started:'2026-11-10'}]:[],partial:page===1}};
 };
 mountSelection(anchor,async()=>{});
 const find=t=>walk(host).find(n=>n.textContent===t),input=t=>walk(host).find(n=>n.attrs['aria-label']===t);
 await click(find('Atualizar colaboradores'));const person=input('Colaborador para monitoria');person.value='Bruno';for(const h of person.events.change)h();
 await find('Buscar ligações por data').onclick();
 assert.ok(find('Ligação disponível — Bruno'));assert.deepEqual(requests.filter(q=>q.get('action')==='calls').map(q=>q.get('page')),['1','2']);
 missing=true;await find('Buscar ligações por data').onclick();assert.ok(!find('Ligação disponível — Bruno'));assert.ok(walk(host).some(n=>n.textContent.includes('Bruno: Nenhum ramal vinculado')));assert.ok(requests.filter(q=>q.get('action')==='calls').every(q=>q.get('collaborator')==='Bruno'));
 await find('Sortear atendimento').onclick();assert.ok(walk(host).some(n=>n.textContent.includes('Nenhum ramal vinculado')));
 }finally{Object.assign(globalThis,saved);}
});
