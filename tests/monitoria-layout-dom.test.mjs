import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {mountSelection} from '../monitoria-selection.js';
import {arrangeMonitoria} from '../monitoria-unified-layout.js';
test('real HTML DOM retains connected controls during full monitoria layout construction',()=>{
 const dom=new JSDOM(readFileSync(new URL('../index.html',import.meta.url),'utf8'),{url:'https://central-auditoria-iota.vercel.app/',runScripts:'outside-only'});
 const prior={document:globalThis.document,window:globalThis.window};
 globalThis.document=dom.window.document;globalThis.window=dom.window;
 try{
  const d=dom.window.document,$=id=>d.getElementById(id),root=$('t-monitoria');
  const original=$('monSupportCandidates');
  mountSelection(original,async()=>{});
  const manualArea=d.createElement('div'),manualButton=d.createElement('button');
  manualArea.hidden=true;original.before(manualArea,manualButton);
  for(const id of ['monChatPdfExport','monChatPdfAttach']){const b=d.createElement('button');b.id=id;$('monExportChat').after(b);}
  assert.doesNotThrow(()=>arrangeMonitoria(root,manualArea,manualButton));
  const selection=$('monUnifiedSelection'),legacy=$('monLegacyControls');
  assert.ok(selection?.isConnected);assert.ok(selection.contains($('monSelectionControls')));
  assert.ok(selection.textContent.includes('Buscar chats por data'));
  assert.ok(selection.textContent.includes('Buscar ligações por data'));
  assert.ok(selection.querySelector('input[aria-label="Ou digite o nome do colaborador"]'));
  assert.ok(selection.contains($('monVoicePlayback')));
  assert.ok($('monUnifiedHistory').contains($('monReviewList')));
  assert.ok($('monUnifiedReports').contains($('monPackagePreview')));
  assert.ok($('monUnifiedSource').contains($('monAudioPlayer')));
  assert.ok(legacy.hidden);assert.ok(!legacy.contains(selection));
  assert.equal(root.querySelectorAll('#monSelectionControls').length,1);
  const manual=[...selection.querySelectorAll('button')].find(b=>b.textContent==='Informar atendimento manualmente');
  assert.ok(manual);manual.click();assert.equal($('monUnifiedSource').hidden,false);
 }finally{Object.assign(globalThis,prior);dom.window.close();}
});
