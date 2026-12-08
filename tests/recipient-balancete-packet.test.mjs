import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
async function loadTs(path) {
  const source = stripTypeScriptTypes(read(path));
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

const scope = await loadTs('../supabase/functions/audit-email-dispatch/recipient-appointment-scope.ts');
const supportPolicy = await loadTs('../supabase/functions/audit-email-dispatch/support-balancete-policy.ts');
const sections = await loadTs('../supabase/functions/audit-email-dispatch/report-sections.ts');
const journey = await loadTs('../supabase/functions/audit-email-dispatch/journey-gaps.ts');
const visuals = await loadTs('../supabase/functions/audit-email-dispatch/email-visuals.ts');
const index = read('../supabase/functions/audit-email-dispatch/index.ts');

const norm = value => String(value ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').trim().toLowerCase();
const safe = value => String(value ?? '').replace(/[\\r\\n\\t]+/g, ' ').slice(0, 140);
const emailEsc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const duration = minutes => {
  const n = Math.max(0, Math.round(minutes));
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0') + ':00';
};
const weekday = date => new Date(date + 'T12:00:00Z').getUTCDay();
const displayDate = date => /^\\d{4}-\\d{2}-\\d{2}$/.test(date) ? date.slice(8,10)+'/'+date.slice(5,7)+'/'+date.slice(0,4) : date;
const workdays = (from, to, holidays) => {
  const result=[];
  for(let date=from;date<=to;){
    if(![0,6].includes(weekday(date))&&!holidays.has(date))result.push(date);
    const next=new Date(date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);date=next.toISOString().slice(0,10);
  }
  return result;
};
const labels = {daily:'Diário',weekly:'Semanal',monthly:'Mensal',annual:'Anual'};

function extractFunction(start, end) {
  const a=index.indexOf(start), b=index.indexOf(end,a);
  assert.ok(a>=0 && b>a, 'Não foi possível localizar '+start);
  return stripTypeScriptTypes(index.slice(a,b));
}

const buildReportSource=extractFunction('function buildReport(', '\\nfunction reportPacket(');
const buildReport=new Function(
  'selectRecipientAppointments','isAuthorizedSupportBalanceteRecipient','norm','safe','E',
  'workdays','duration','emailEsc','weekday','displayDate','REPORT_LABEL','reportSectionOn',
  'calculateJourneyGaps',
  buildReportSource+'; return buildReport;'
)(
  scope.selectRecipientAppointments,
  supportPolicy.isAuthorizedSupportBalanceteRecipient,
  norm,safe,()=> 'false',workdays,duration,emailEsc,weekday,displayDate,labels,
  sections.reportSectionOn,journey.calculateJourneyGaps
);

const packetSource=extractFunction('function reportPacket(', '\\nasync function voiceChatSection(');
const reportPacket=new Function(
  'REPORT_LABEL','safe','reportSectionFlags','canReceiveCsat','reportSectionOn','FORECAST_POLICY',
  packetSource+'; return reportPacket;'
)(
  labels,safe,sections.reportSectionFlags,visuals.canReceiveCsat,sections.reportSectionOn,'production-only-v1'
);

const intelligence={
  id:'e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d',
  name:'Keila — Balancete da Inteligência',
  email:'inteligencia.gerencia@arquem.com.br',
  active:true,scope:'management',
  sectors:['Testes (QA)','Qualidade','Implantação','Sucesso do Cliente','Treinamento'],
  collaborator_name:null,collaborator_names:[],
  daily_target_minutes:480,minimum_percent:80
};
const support={
  id:'6fef9b8a-c2a4-4031-9496-733b6f846d76',
  name:'Keila — Balancete do Suporte',
  email:'inteligencia.gerencia@arquem.com.br',
  active:true,scope:'sector',sector:'Suporte',sectors:['Suporte'],
  collaborator_name:null,collaborator_names:[],
  daily_target_minutes:480,minimum_percent:80
};

const appointments=[
  {ticket_id:'101',sector:'Testes (QA)',collaborator_name:'QA One',appointment_date:'2026-12-01',duration_minutes:60,activity:'Triagem'},
  {ticket_id:'102',sector:'Qualidade',collaborator_name:'Quality One',appointment_date:'2026-12-02',duration_minutes:30,activity:'Auditoria'},
  {ticket_id:'103',sector:'Implantação',collaborator_name:'Implant One',appointment_date:'2026-12-03',duration_minutes:90,activity:'Configuração'},
  {ticket_id:'104',sector:'Sucesso do Cliente',collaborator_name:'Success One',appointment_date:'2026-12-03',duration_minutes:45,activity:'Acompanhamento'},
  {ticket_id:'105',sector:'Treinamento',collaborator_name:'Training One',appointment_date:'2026-12-04',duration_minutes:75,activity:'Capacitação'},
  {ticket_id:'106',sector:'Suporte',collaborator_name:'Support One',appointment_date:'2026-12-04',duration_minutes:120,activity:'Atendimento'},
  {ticket_id:'107',sector:'Produção',collaborator_name:'Production One',appointment_date:'2026-12-04',duration_minutes:180,activity:'Execução'},
  {ticket_id:'108',sector:'Comercial',collaborator_name:'Sales One',appointment_date:'2026-12-04',duration_minutes:240,activity:'Prospecção'}
];
const clients=appointments.map(row=>({ticket_id:row.ticket_id,client_name:'Empresa '+row.ticket_id}));
const from='2026-12-01',to='2026-12-04',holidays=new Set();

function packetFor(rec, rows=appointments) {
  const report=buildReport(rec,rows,from,to,'weekly',holidays,false,clients);
  const alerts={attachmentTickets:report.exportData.collaborators.map((row,i)=>({id:String(101+i)}))};
  return {report,packet:reportPacket(rec,report,alerts,from,to,'weekly',false,false,clients,[],{metric:{total:1,excelente:1},ratings:[{score:10}]})};
}

test('PDF/XLSX packet for Intelligence contains only the five authorized sectors',()=>{
  const {report,packet}=packetFor(intelligence);
  assert.equal(report.metrics.appointments,5);
  assert.equal(report.metrics.tickets,5);
  assert.equal(report.metrics.minutes,300);
  assert.deepEqual(report.exportData.visual.sectors.map(x=>x.sector).sort(),[
    'Implantação','Qualidade','Sucesso do Cliente','Testes (QA)','Treinamento'
  ].sort());
  assert.deepEqual(packet.collaborators.map(x=>x.name).sort(),[
    'Implant One','QA One','Quality One','Success One','Training One'
  ].sort());
  assert.deepEqual(packet.activities.map(x=>x.name).sort(),[
    'Acompanhamento','Auditoria','Capacitação','Configuração','Triagem'
  ].sort());
  assert.deepEqual(packet.customers.map(x=>x.name).sort(),[
    'Empresa 101','Empresa 102','Empresa 103','Empresa 104','Empresa 105'
  ].sort());
  assert.equal(packet.csat,null);
  assert.equal(packet.reportSections.daily_detail,true);
  assert.equal(packet.reportSections.customers,true);
  assert.equal(packet.reportSections.activities,true);
});

test('PDF/XLSX packet for Keila Support contains Support only and no Production or Commercial data',()=>{
  const {report,packet}=packetFor(support);
  assert.equal(report.metrics.appointments,1);
  assert.equal(report.metrics.tickets,1);
  assert.equal(report.metrics.minutes,120);
  assert.deepEqual(report.exportData.visual.sectors,[{sector:'Suporte',minutes:120}]);
  assert.equal(packet.collaborators.length,1);
  assert.equal(packet.collaborators[0].name,'Support One');
  assert.deepEqual(packet.activities.map(x=>x.name),['Atendimento']);
  assert.deepEqual(packet.customers.map(x=>x.name),['Empresa 106']);
  assert.equal(packet.csat,null,'Keila Support must not receive CSAT by virtue of the new allowlist');
});

test('PDF/XLSX packet suppresses sections explicitly disabled by recipient configuration',()=>{
  const restricted={...intelligence,report_sections:{daily_detail:false,customers:false,activities:false}};
  const {report,packet}=packetFor(restricted);
  assert.equal(packet.reportSections.daily_detail,false);
  assert.equal(packet.reportSections.customers,false);
  assert.equal(packet.reportSections.activities,false);
  assert.deepEqual(packet.daily,[]);
  assert.deepEqual(packet.customers,[]);
  assert.deepEqual(packet.activities,[]);
  assert.doesNotMatch(report.detailsHtml,/Horas por colaborador, dia a dia|Empresas com maior consumo de horas/);
});

test('out-of-scope rows cannot change Intelligence totals or exported PDF/XLSX datasets',()=>{
  const full=packetFor(intelligence);
  const scopedOnly=packetFor(intelligence,appointments.filter(row=>
    !['Suporte','Produção','Comercial'].includes(row.sector)
  ));
  assert.equal(full.report.metrics.minutes,scopedOnly.report.metrics.minutes);
  assert.equal(full.report.metrics.appointments,scopedOnly.report.metrics.appointments);
  assert.deepEqual(full.packet.collaborators,scopedOnly.packet.collaborators);
  assert.deepEqual(full.packet.activities,scopedOnly.packet.activities);
  assert.deepEqual(full.packet.customers,scopedOnly.packet.customers);
});
