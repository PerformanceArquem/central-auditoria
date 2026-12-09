import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const helperSource=readFileSync(new URL('../supabase/functions/_shared/homologation-email-guard.ts',import.meta.url),'utf8');
const helper=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(helperSource)).toString('base64'));

test('homologação mantém a trava de envio real ativada',()=>{
  assert.equal(helper.HOMOLOGATION_EMAIL_SAFE_MODE,true);
});

test('bloqueia ações de envio, reenvio e escrita externa',()=>{
  for(const action of ['failed_report_send','ticket_charge_notes_dispatch','ticket_charge_validate','ticket_charge_send',
    'test','dispatch','dispatch_noon_partial','dispatch_weekly_preliminary','prepare','send','scheduled','triage_send']){
    assert.equal(helper.isHomologationActionBlocked(action),true,action);
  }
  assert.equal(helper.isHomologationActionBlocked('manual_official'),true);
  assert.equal(helper.isHomologationActionBlocked('email_delivery_control',{paused:false}),true);
});

test('preserva prévias e consultas que não enviam mensagens',()=>{
  assert.equal(helper.isHomologationActionBlocked('manual_official',{previewOnly:true}),false);
  for(const action of ['preview_audit','failed_report_review','comparison_preview','attachment_probe','timing_probe','status','preview','validate']){
    assert.equal(helper.isHomologationActionBlocked(action),false,action);
  }
  assert.equal(helper.isHomologationActionBlocked('email_delivery_control'),false);
  assert.equal(helper.isHomologationActionBlocked('email_delivery_control',{paused:true}),false);
});

test('barreira final impede sendMail e chamadas diretas ao provedor',()=>{
  assert.throws(()=>helper.assertEmailSendAllowedInHomologation('test'),/Nenhum e-mail foi enviado/);
  assert.throws(()=>helper.assertEmailSendAllowedInHomologation('triage_send'),/Nenhum e-mail foi enviado/);
  assert.doesNotThrow(()=>helper.assertEmailSendAllowedInHomologation('preview',true));
});

test('as duas funções de envio consultam a trava antes de despachar',()=>{
  const root=new URL('../',import.meta.url);
  const dispatch=readFileSync(new URL('supabase/functions/audit-email-dispatch/index.ts',root),'utf8');
  const triage=readFileSync(new URL('supabase/functions/intelligence-triage-report/index.ts',root),'utf8');
  assert.match(dispatch,/isHomologationActionBlocked\(action,payload\)/);
  assert.match(dispatch,/assertEmailSendAllowedInHomologation\('audit-email-dispatch',previewOnly\)/);
  assert.match(triage,/isHomologationActionBlocked\(String\(body\.action\|\|''\),body\)/);
  assert.match(triage,/assertEmailSendAllowedInHomologation\('intelligence-triage-report'\)/);
  assert.match(triage,/action==='triage_send'.*assertEmailSendAllowedInHomologation/s);
});
