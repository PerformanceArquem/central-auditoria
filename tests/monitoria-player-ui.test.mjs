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
