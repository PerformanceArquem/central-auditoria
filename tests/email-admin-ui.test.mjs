import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const extract=id=>{
 const escaped=id.replace(/[.*+?^\$\{\}()|[\]\\]/g,'\\$&');
 const regex=new RegExp('<script\\b[^>]*id="'+escaped+'"[^>]*>([\\s\\S]*?)<\\/script>','i');
 const match=html.match(regex);
 assert.ok(match,'Script '+id+' não encontrado');
 return match[1];
};
test('painel de destinatários compila e registra o evento de clique',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(source,/emailAdminOpen'\)\.addEventListener\('click'/);
 assert.match(html,/id="emailAdminOpen"/);
 assert.match(html,/id="emailAdminPanel"/);
});
test('a prévia administrativa usa o HTML executivo completo retornado pelo servidor',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.match(source,/typeof data\.html!=='string'/);
 assert.match(source,/frame\.srcdoc=data\.html/);
 assert.match(source,/area\.replaceChildren\(frame\)/);
});
test('os scripts essenciais de interface compilam',()=>{
 for(const id of ['reportPreviewScript','executiveReportScript','productionAuditScript']){
  assert.doesNotThrow(()=>new Function(extract(id)),id);
 }
});

test('cobrança permite selecionar os e-mails corporativos cadastrados',()=>{
 const source=extract('tm-application-source');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(html,/id="alarmEmailRecipient"[^>]*onchange="alarmRecipientChanged\(\)"/);
 assert.match(html,/id="alarmEmailRecipientOther"/);
 assert.match(source,/audit_email_recipients/);
 assert.match(source,/eq\('active',true\)/);
 assert.match(source,/audit_is_email_admin/);
 assert.match(source,/alarmLoadRegisteredRecipients\(\)/);
 assert.match(source,/const recipient=alarmRecipientEmail\(\)/);
 assert.match(source,/alarmEmailInvalidate\(\)/);
});

test('ranking mostra situação de e-mail e relatório com exportação',()=>{
 const source=extract('tm-application-source');
 assert.doesNotThrow(()=>new Function(source));
 for(const name of ['alarmEmailTicketBadge','alarmEmailHistoryLoad','alarmEmailHistoryExport','alarmEmailHistoryRender']){
  assert.ok(source.includes('function '+name+'(')||source.includes('async function '+name+'('),name+' ausente');
 }
 assert.match(html,/id="alarmEmailHistoryRows"/);
 assert.match(html,/id="alarmEmailHistoryFilter"/);
 assert.match(source,/ticket_charge_history/);
 assert.match(source,/alarmEmailRequestId=ccBlocked\?'':crypto\.randomUUID\(\)/);
 assert.match(source,/requestId:alarmEmailRequestId/);
 assert.match(source,/✉ E-mail enviado/);
 assert.match(source,/✉ Verificar envio/);
});

test('cobrança informa chamados não sincronizados e bloqueia envio antes da prévia',()=>{
 const source=extract('tm-application-source');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(html,/id="alarmEmailRemoveMissing"/);
 assert.match(html,/id="alarmEmailSend"[^>]*disabled/);
 assert.match(source,/alarmEmailMissingIds/);
 assert.match(source,/e\.missingIds/);
 assert.match(source,/function alarmRemoveMissingTickets\(\)/);
 assert.match(source,/alarmEmailApproved=ccBlocked\?'':signature/);
});

test('prévia da cobrança usa o mesmo HTML enviado, com isolamento e texto opcional',()=>{
 const app=extract('tm-application-source');
 assert.doesNotThrow(()=>new Function(app));
 assert.match(html,/id="alarmEmailPreviewFrame"[^>]*sandbox="allow-popups allow-popups-to-escape-sandbox"/);
 assert.match(html,/Ver versão em texto do e-mail/);
 assert.match(app,/alarmEmailPreviewFrame'\)\.srcdoc=data\.html/);
 assert.match(app,/if\(typeof data\.html!=='string'/);
 assert.match(app,/frame\.removeAttribute\('srcdoc'\)/);
});

test('a Direção pode habilitar o relatório diário no cadastro',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.match(source,/\$\('emailDaily'\)\.disabled=false/);
 assert.doesNotMatch(source,/if\(directionForm\(\)\)data\.daily_enabled=false/);
});

test('módulo de liberação usa autorização de administrador e preserva demais cadastros',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.doesNotThrow(()=>new Function(source));
 for(const id of ['emailReportReleaseOpen','emailReportReleasePanel','emailReleaseRows','emailReleaseStatus','emailReleaseRefresh']) assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(source,/async function verify\(\)/);
 assert.match(source,/function renderReportRelease\(\)/);
 assert.match(source,/data-release-save/);
 assert.match(source,/await verify\(\)/);
 assert.match(source,/allowed_report_types:codes/);
 assert.match(source,/original===null\?\['ticket_followup'\]:original/);
 assert.match(source,/\.eq\('active',true\)/);
 assert.match(source,/Nenhum e-mail enviado/);
});

test('histórico de envios e aberturas filtra por intervalo de datas inclusivo em Brasília',()=>{
  const source=extract('emailAdminIntegratedScript');
  assert.doesNotThrow(()=>new Function(source));
  for(const id of ['emailHistoryFrom','emailHistoryTo','emailHistoryClearDates']) assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(source,/dateFrom>dateTo/);
  assert.match(source,/dateNext\(dateTo\)/);
  assert.match(source,/logsQuery\.gte\('created_at',dateStart\)/);
  assert.match(source,/logsQuery\.lt\('created_at',dateEnd\)/);
  assert.match(source,/receiptQuery\.gte\('created_at',dateStart\)/);
  assert.match(source,/receiptQuery\.lt\('created_at',dateEnd\)/);
  assert.match(source,/emailHistoryClearDates'\)\.addEventListener\('click'/);
});

test('monitoramento de e-mails tem acesso visível, datas e somente status de abertura',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(html,/id="emailMonitoringOpen"/);
 assert.match(html,/id="emailMonitoringPanel"/);
 assert.match(html,/id="emailHistoryFrom"/);
 assert.match(html,/id="emailHistoryTo"/);
 assert.match(source,/emailMonitoringPanel'\)\.scrollIntoView/);
 assert.match(html,/Aberturas detectadas<\/h3>/);
 assert.doesNotMatch(html,/<th>Confirmado em<\/th>/);
 assert.match(source,/x\.first_opened_at\?'Abertura detectada':'Sem abertura detectada'/);
});

test('prévia oficial exibe o HTML executivo completo em iframe isolado',()=>{
 const source=extract('emailAdminIntegratedScript');
 assert.doesNotThrow(()=>new Function(source));
 assert.match(source,/typeof data\.html!=='string'/);
 assert.match(source,/frame\.setAttribute\('sandbox','allow-popups allow-popups-to-escape-sandbox'\)/);
 assert.match(source,/frame\.srcdoc=data\.html/);
 assert.match(source,/area\.replaceChildren\(frame\)/);
 assert.match(source,/Prévia completa do relatório executivo HTML/);
});


const guardian=readFileSync(new URL('../email-guardian-studio.js',import.meta.url),'utf8');

test('Guardian do e-mail aparece no módulo administrativo e o script compila',()=>{
 assert.match(html,/id="emailGuardianOpen"/);
 assert.match(html,/id="emailGuardianPanel" class="card hide"/);
 assert.match(html,/<script src="\/email-guardian-studio\.js"><\/script>/);
 assert.doesNotThrow(()=>new Function(guardian));
 assert.match(guardian,/panel\.classList\.remove\("hide"\)/);
 assert.match(guardian,/client\.rpc\("audit_is_email_admin"\)/);
});

test('Guardian monitora os despachos e as execuções do gerador sem disparar mensagens',()=>{
 for(const id of ['emailGuardianKpis','emailGuardianRunSummary','emailGuardianIssues','emailGuardianActions','emailGuardianRuns','emailGuardianDispatches','emailGuardianEmailRuns']){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(guardian,/invoke\("health"\)/);
 assert.match(guardian,/h\.guardian && h\.guardian\.recentRuns/);
 assert.match(guardian,/invoke\("layout_list"\)/);
 assert.match(guardian,/email\.recentDispatches/);
 assert.match(guardian,/email\.recentRuns/);
 assert.match(guardian,/jobs\.job6\.successes24h/);
 assert.match(guardian,/jobs\.job7\.failures24h/);
 assert.match(guardian,/rec\.emailGate/);
 assert.match(guardian,/failedEmailJobsLast24h/);
 assert.match(guardian,/jobs\.emailDispatch/);
 assert.match(guardian,/jobs\.emailPrepare/);
 assert.match(guardian,/jobs\.emailManagement/);
 assert.match(guardian,/jobs\.emailRetry/);
 assert.doesNotMatch(guardian,/action:\s*["'](?:dispatch|send|prepare|retry)["']/i);
 assert.doesNotMatch(guardian,/functions\.invoke\(["']audit-email-dispatch["']\s*,\s*\{\s*body:\s*\{\s*action:\s*["'](?:dispatch|send|prepare)/i);
});

test('Estúdio de layouts usa Gemini somente para o tema, com rascunhos e versionamento',()=>{
 for(const id of ['emailGuardianPrompt','emailGuardianGenerate','emailGuardianPreview','emailGuardianSave','emailGuardianPublish','emailGuardianVersions','emailGuardianLayoutFrame','emailGuardianLayoutTests']){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(guardian,/layout_generate/);
 assert.match(guardian,/layout_save/);
 assert.match(guardian,/layout_test/);
 assert.match(guardian,/layout_publish/);
 assert.match(guardian,/layout_rollback/);
 assert.match(html,/Gemini 2\.5 Flash/);
 assert.match(guardian,/Nenhum e-mail enviado/);
 assert.doesNotMatch(guardian,/GEMINI_API_KEY/);
});

test('prévia real do relatório usa apenas referência de período e exige confirmação sem envio',()=>{
 for(const id of ['emailGuardianRecipient','emailGuardianReferenceDate','emailGuardianKind','emailGuardianRealPreview','emailGuardianRealFrame']){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(guardian,/action: "preview_audit"/);
 assert.match(guardian,/referenceDate: referenceDate/);
 assert.match(guardian,/\$\("emailGuardianReferenceDate"\)\.value = today/);
 assert.match(guardian,/result\.data\.sent !== false/);
 assert.match(guardian,/Prévia de .*data\.from/);
 assert.match(html,/id="emailGuardianRealFrame"[^>]*sandbox=""/);
});
