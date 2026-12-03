import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountManual} from '../monitoria-manual.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.attrs={};this.value='';this.textContent='';}
 append(...nodes){this.children.push(...nodes);if(this.tag==='select'&&this.children.length&&this.value==='')this.value=this.children[0].value;}
 replaceChildren(){this.children=[];}
 setAttribute(k,v){this.attrs[k]=v;}
}
const all=n=>[n,...n.children.flatMap(all)];
test('real manual form renders all criteria and updates score for both channels',()=>{
 const saved=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  for(const channel of ['chat','voice']){
   const root=new Element('section');let latest;
   mountManual(root,channel,a=>{latest=a;});
   assert.equal(latest.scoreSuggestion,100);
   const selects=all(root).filter(n=>n.tag==='select');
   assert.equal(selects.length,channel==='chat'?17:16);
   const criterion=selects[4];criterion.value='nao_conforme';criterion.onchange();
   assert.equal(latest.scoreSuggestion,channel==='chat'?95:92.5);
  }
 }finally{globalThis.document=saved;}
});
test('selection awaits form mount before scroll; load errors keep retry visible',()=>{
 const ui=read('monitoria-ui.js'),layout=read('monitoria-unified-layout.js');
 assert.match(ui,/await openManualForm\(\);\s*const workspace/);
 assert.match(ui,/mountManual\(manualArea,selectedChannel/);
 assert.match(ui,/manualArea\.hidden=false;manualButton\.hidden=true;formNotice\.hidden=true/);
 assert.match(ui,/manualButton\.hidden=false;formNotice\.hidden=false;formNotice\.textContent='Não foi possível/);
 assert.match(ui,/Avaliar este chat/);
 assert.match(layout,/form\.append\(manualButton,\$\('monManualFormNotice'\),manualArea\)/);
});
