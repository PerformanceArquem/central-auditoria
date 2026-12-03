import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('chat rows offer independent read-only preview before opening assessment',()=>{
 const selection=read('monitoria-selection.js');
 assert.match(selection,/mountSelection\(anchor,openSample,previewChat\)/);
 assert.match(selection,/channel==='chat'&&typeof previewChat==='function'/);
 assert.match(selection,/previewChat\(\{name,sample,trigger:preview\}\)/);
 assert.match(selection,/row\.append\(preview\)/);
 assert.match(selection,/await openSample\(\{channel,name,sample\}\)/);
});
test('preview does not reset or mutate assessment state and uses protected chat endpoint',()=>{
 const ui=read('monitoria-ui.js');
 const preview=ui.slice(ui.indexOf(' function previewChat('),ui.indexOf(' function resetChatCoverage('));
 assert.match(preview,/dialog\.showModal\(\)/);
 assert.match(preview,/controller\.abort\(\)/);
 assert.match(preview,/Authorization:'Bearer '\+session\.access_token/);
 assert.match(preview,/monitoria=movidesk/);
 assert.match(preview,/mountChatView\(root,/);
 assert.doesNotMatch(preview,/\b(?:resetSelectedEvidence|loadChat|resetChatCoverage|saveReview)\s*\(/);
 assert.doesNotMatch(preview,/\b(?:lastAnalysis|originalChat|channel|sourceEvidenceKind)\s*=/);
 assert.match(ui,/mountSelection\(\$\('monSupportCandidates'\),openSampleForEvaluation,/);
});
