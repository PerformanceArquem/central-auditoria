import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('workspace preserves existing form and evidence nodes with responsive independent panes',()=>{
 const layout=read('monitoria-unified-layout.js');
 assert.match(layout,/evidencePane\.append\(source\)/);
 assert.match(layout,/evaluationPane\.append\(form,save\)/);
 assert.match(layout,/workspace\.dataset\.layout='split'/);
 assert.match(layout,/@container \(min-width:880px\)/);
 assert.match(layout,/overflow:auto;overscroll-behavior:contain/);
 assert.match(layout,/workspace\.hidden=source\.hidden/);
 assert.match(layout,/split\?'stacked':'split'/);
});
test('voice assessment exposes playback in the evidence pane and pauses list playback',()=>{
 const ui=read('monitoria-ui.js'),layout=read('monitoria-unified-layout.js');
 assert.match(ui,/monSelectionAudio'\)\?\.pause\(\);recording=await openProtectedRecording/);
 assert.match(ui,/inline:false,preparedMedia/);
 assert.match(layout,/audioRow\.hidden=!voice/);
 assert.match(layout,/transcriptTools\.hidden=false/);
 assert.match(read('monitoria-manual.js'),/data-field-label/);
});
