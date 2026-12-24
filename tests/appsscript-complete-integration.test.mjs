import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const backend=readFileSync('supabase/functions/audit-email-dispatch/index.ts','utf8');
const send=backend.slice(backend.indexOf('async function sendMail('),backend.indexOf('async function isAdmin('));
const appsscript=readFileSync('apps-script/central-auditoria-emails-completo.gs','utf8');

test('email transport receives only the rendered text and HTML report bodies',()=>{
  assert.ok(send.includes('texto: cleanText, html: cleanHtml'));
  assert.ok(!send.includes('reportData:cleanReportData'));
  assert.ok(!send.includes('attachments:'));
  assert.ok(!send.includes('result.anexos'));
});

test('obsolete attachment capabilities and probe endpoints are absent from backend',()=>{
  assert.ok(!backend.includes('attachment_health'));
  assert.ok(!backend.includes('attachment_probe'));
  assert.ok(!backend.includes('attachmentIntegration'));
});

test('Apps Script doPost transports HTML/text without creating or attaching files',()=>{
  const start=appsscript.indexOf('function doPost(e)');
  const end=appsscript.indexOf('// Gerador PDF/XLSX');
  assert.ok(start>=0 && end>start,'Expected Apps Script transport entrypoint');
  const transport=appsscript.slice(start,end);
  const sent=[];
  const context={
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>key==='MAIL_SECRET'?'unit-test-secret':null})},
    MailApp:{getRemainingDailyQuota:()=>10,sendEmail:message=>sent.push(message)},
    ContentService:{
      MimeType:{JSON:'application/json'},
      createTextOutput:value=>({setMimeType(){return this;},getContent(){return value;}})
    },
    console:{error(){}},JSON,String,RegExp
  };
  vm.runInNewContext(transport,context);
  const response=JSON.parse(context.doPost({postData:{contents:JSON.stringify({
    token:'unit-test-secret',
    email:'qa@example.test',
    assunto:'Relatório de homologação',
    texto:'Resumo de teste sem envio real.',
    html:'<p>Resumo de teste sem envio real.</p>'
  })}}).getContent());
  assert.deepEqual(response,{sucesso:true,anexos:0});
  assert.equal(sent.length,1,'Only the mocked MailApp transport should be called');
  assert.equal(sent[0].to,'qa@example.test');
  assert.equal(sent[0].subject,'Relatório de homologação');
  assert.equal(sent[0].body,'Resumo de teste sem envio real.');
  assert.equal(sent[0].htmlBody,'<p>Resumo de teste sem envio real.</p>');
  assert.equal(Object.hasOwn(sent[0],'attachments'),false,'No PDF/XLSX attachment may be passed');
});
