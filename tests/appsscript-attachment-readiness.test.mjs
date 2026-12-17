import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const main=await readFile(new URL('../apps-script/central-auditoria-emails-completo.gs',import.meta.url),'utf8');
const extension=await readFile(new URL('../apps-script/arquem-relatorios-anexos.gs',import.meta.url),'utf8');

test('official Apps Script capability is HTML-only and authenticated',()=>{
  const props=new Map([['MAIL_SECRET','test-secret']]);
  const sent=[];
  const context={
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key)||null})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:value=>({setMimeType(){return this},getContent(){return value}})},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:options=>sent.push(options)},
    console,Date,JSON
  };
  vm.createContext(context);
  vm.runInContext(extension,context);
  vm.runInContext(main,context);
  const call=token=>JSON.parse(context.doPost({postData:{contents:JSON.stringify({token,action:'capabilities'})}}).getContent());
  const denied=call('wrong');
  assert.equal(denied.sucesso,false);
  const allowed=call('test-secret');
  assert.equal(allowed.sucesso,true);
  assert.deepEqual([...allowed.formats],['html']);
  assert.equal(allowed.attachments,false);
  assert.equal(allowed.executiveHtmlReady,true);
  assert.equal(allowed.sectionPermissionsSupported,false);
  assert.equal(allowed.postCloseAdjustmentsSupported,false);
  assert.equal(sent.length,0);
});

test('HTML-only flow has no PDF or Excel attachment gate',()=>{
  assert.match(main,/formats:\['html'\]/);
  assert.match(main,/attachments:false/);
  assert.doesNotMatch(main,/arquemExecCreateReportAttachments_\(dados\.reportData\)/);
  assert.match(extension,/function arquemEmailHtmlExecutivo_\(/);
});

test('HTML renderer contains no document download links',()=>{
  const start=extension.indexOf('function arquemEmailHtmlExecutivo_');
  const end=extension.indexOf('function arquemTesteEmailHtmlExecutivoSemEnvio',start);
  const renderer=extension.slice(start,end);
  assert.doesNotMatch(renderer,/Abrir PDF|Abrir Excel|pdfUrl|xlsxUrl/);
});
