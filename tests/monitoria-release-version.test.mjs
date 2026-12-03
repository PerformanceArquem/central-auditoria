import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('all monitoria entry scripts and dynamic imports share release version',()=>{
 const html=read('index.html'),version=html.match(/id="monReleaseVersion"[^>]*>Versão Monitoria: ([^ ]+)/)?.[1];assert.ok(version);
 const src=[...html.matchAll(/src="\.\/monitoria-[^"]+\.js\?v=([^"]+)"/g)];assert.equal(src.length,3);assert.ok(src.every(x=>x[1]===version));
 for(const p of ['monitoria-ui.js','monitoria-packages.js']){const imports=[...read(p).matchAll(/import\('\.\/monitoria-[^']+\.js\?v=([^']+)'\)/g)];assert.ok(imports.length);assert.ok(imports.every(x=>x[1]===version));assert.ok(!/import\('\.\/monitoria-[^']+\.js'\)/.test(read(p)));}
});
