import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

async function loadTs(path, exportName) {
  let source = readFileSync(new URL(path, import.meta.url), 'utf8');
  if (['report-comparisons.ts','late-adjustments.ts','dashboard-report.ts'].some(name => path.endsWith(name))) {
    let shared = readFileSync(
      new URL('../supabase/functions/audit-email-dispatch/recipient-appointment-scope.ts', import.meta.url), 'utf8'
    );
    shared = shared.split(String.fromCharCode(10)).filter(line => !line.startsWith('type Row =')).join(String.fromCharCode(10));
    const importLine = 'import {recipientScopeMatches} from "./recipient-appointment-scope.ts";';
    if (!source.includes(importLine)) throw new Error('Shared recipient scope import missing in ' + path);
    source = source.replace(importLine, shared);
  }
  source = stripTypeScriptTypes(source);
  const loaded = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  return loaded[exportName];
}

const buildComparisons = await loadTs('../supabase/functions/audit-email-dispatch/report-comparisons.ts', 'buildComparisons');
const indexSource = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');
const comparisonsSource = readFileSync(new URL('../supabase/functions/audit-email-dispatch/report-comparisons.ts', import.meta.url), 'utf8');
const canReceiveCsat = await loadTs('../supabase/functions/audit-email-dispatch/email-visuals.ts', 'canReceiveCsat');
const forecastReportEligible = await loadTs('../supabase/functions/audit-email-dispatch/forecast-variance.ts', 'forecastReportEligible');
const allowedAppointment = await loadTs('../supabase/functions/audit-email-dispatch/late-adjustments.ts', 'allowedAppointment');
const dashboardReport = await loadTs('../supabase/functions/audit-email-dispatch/dashboard-report.ts', 'dashboardReport');

const intelligence = {
  id:'e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d',
  email:'inteligencia.gerencia@arquem.com.br',
  active:true,
  scope:'management',
  sectors:['Testes (QA)','Qualidade','Implantação','Sucesso do Cliente','Treinamento'],
  collaborator_names:[]
};

const appointments = [
  {ticket_id:'101',sector:'Testes (QA)',collaborator_name:'QA One',appointment_date:'2026-12-02',duration_minutes:60,activity:'Triagem'},
  {ticket_id:'102',sector:'Qualidade',collaborator_name:'Quality One',appointment_date:'2026-12-02',duration_minutes:30,activity:'Auditoria'},
  {ticket_id:'103',sector:'Implantação',collaborator_name:'Implant One',appointment_date:'2026-12-03',duration_minutes:90,activity:'Configuração'},
  {ticket_id:'104',sector:'Sucesso do Cliente',collaborator_name:'Success One',appointment_date:'2026-12-03',duration_minutes:45,activity:'Acompanhamento'},
  {ticket_id:'105',sector:'Treinamento',collaborator_name:'Training One',appointment_date:'2026-12-04',duration_minutes:75,activity:'Capacitação'},
  {ticket_id:'106',sector:'Suporte',collaborator_name:'Support One',appointment_date:'2026-12-04',duration_minutes:120,activity:'Atendimento'},
  {ticket_id:'107',sector:'Produção',collaborator_name:'Production One',appointment_date:'2026-12-04',duration_minutes:180,activity:'Execução'},
  {ticket_id:'108',sector:'Comercial',collaborator_name:'Sales One',appointment_date:'2026-12-04',duration_minutes:240,activity:'Prospecção'}
];

const tickets = [
  {ticket_id:'101',sector:'Testes (QA)',owner:{name:'QA One'},owner_histories:[
    {ownerTeam:'Suporte',owner:{name:'Support One'},changedDate:'2026-12-01T09:00:00Z'},
    {ownerTeam:'Testes (QA)',owner:{name:'QA One'},changedDate:'2026-12-02T09:00:00Z'},
    {ownerTeam:'Produção',owner:{name:'Production One'},changedDate:'2026-12-04T09:00:00Z'}
  ]},
  {ticket_id:'103',sector:'Implantação',owner:{name:'Implant One'},owner_histories:[
    {ownerTeam:'Implantação',owner:{name:'Implant One'},changedDate:'2026-12-03T09:00:00Z'}
  ]},
  {ticket_id:'104',sector:'Sucesso do Cliente',owner:{name:'Success One'},owner_histories:[
    {ownerTeam:'Sucesso do Cliente',owner:{name:'Success One'},changedDate:'2026-12-03T10:00:00Z'}
  ]},
  {ticket_id:'106',sector:'Suporte',owner:{name:'Support One'},owner_histories:[
    {ownerTeam:'Suporte',owner:{name:'Support One'},changedDate:'2026-12-04T09:00:00Z'}
  ]},
  {ticket_id:'107',sector:'Produção',owner:{name:'Production One'},owner_histories:[
    {ownerTeam:'Produção',owner:{name:'Production One'},changedDate:'2026-12-04T09:00:00Z'}
  ]}
];

test('Intelligence comparisons include exactly the five authorized sectors', () => {
  const result = buildComparisons(
    intelligence, appointments, tickets,
    '2026-12-01', '2026-12-08', new Set(), true
  );
  assert.deepEqual(
    result.sectors.map(row => row.sector).sort(),
    ['Implantação','Qualidade','Sucesso do Cliente','Testes (QA)','Treinamento'].sort()
  );
  assert.ok(result.sectors.every(row => row.appointments === 1));
  assert.equal(result.sectors.reduce((sum,row)=>sum+row.minutes,0),300);
  assert.equal(result.sectors.reduce((sum,row)=>sum+row.incoming,0),5);
  assert.equal(result.historyComplete,true);
});

test('out-of-scope Support, Production and Commercial appointments do not affect Intelligence comparison totals', () => {
  const allowed = buildComparisons(intelligence,appointments,tickets,'2026-12-01','2026-12-08',new Set(),true);
  const withoutOtherSectors = buildComparisons(
    intelligence,appointments.filter(row=>!['Suporte','Produção','Comercial'].includes(row.sector)),
    tickets.filter(row=>!['Suporte','Produção'].includes(row.sector)),
    '2026-12-01','2026-12-08',new Set(),true
  );
  assert.deepEqual(allowed.sectors,withoutOtherSectors.sectors);
  assert.deepEqual(allowed.monthly,withoutOtherSectors.monthly);
});

test('ticket alerts and comparisons both call the shared recipient scope policy', () => {
  assert.ok(indexSource.includes('if(!recipientScopeMatches(rec,sector,owner))continue;'));
  assert.ok(comparisonsSource.includes('import {recipientScopeMatches} from "./recipient-appointment-scope.ts";'));
  assert.ok(comparisonsSource.includes('recipientScopeMatches(rec,sector,owner)'));
});

test('Keila Support balancete does not silently gain the separate CSAT permission', () => {
  const keilaSupport = {
    id:'6fef9b8a-cd33-4ef3-8d78-30e07ba1b4e2',
    email:'inteligencia.gerencia@arquem.com.br',
    scope:'sector',
    sectors:['Suporte'],
    collaborator_name:null,
    collaborator_names:[]
  };
  const carlaSupport = {
    id:'40752b0b-c2a4-4031-9496-733b6f846d76',
    email:'financeiro@arquem.com.br',
    scope:'sector',
    sectors:['Suporte'],
    collaborator_name:null,
    collaborator_names:[]
  };
  assert.equal(canReceiveCsat(carlaSupport),true);
  assert.equal(canReceiveCsat(keilaSupport),false);
});

test('Intelligence and Support balancetes remain outside the Production-only forecast section', () => {
  const support = {scope:'sector',sectors:['Suporte']};
  assert.equal(forecastReportEligible(intelligence),false);
  assert.equal(forecastReportEligible(support),false);
  assert.equal(forecastReportEligible({scope:'management',sectors:['Produção']}),true);
});

test('late adjustment details use the same five-sector boundary as the balancete', () => {
  const allowed = appointments.map(row => allowedAppointment(intelligence,row));
  assert.deepEqual(allowed,[true,true,true,true,true,false,false,false]);
  assert.equal(allowedAppointment({...intelligence,collaborator_names:['Quality One']},appointments[1]),true);
  assert.equal(allowedAppointment({...intelligence,collaborator_names:['Quality One']},appointments[2]),false);
});

test('administrative collaborator preview applies sector and collaborator filters together', async () => {
  const profile = {...intelligence,collaborator_names:[]};
  const result = await dashboardReport(
    {period:'day',date:'2026-12-08',recipientId:profile.id},
    {
      source:async()=>appointments,
      recipients:async()=>[profile],
      holidays:async()=>new Set(),
      state:async()=>({completed:true}),
      recentCoverage:async()=>({ready:true,lastSuccess:'2026-12-08T12:00:00.000Z'}),
      norm:value=>String(value??'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLowerCase(),
      today:()=> '2026-12-08'
    }
  );
  assert.deepEqual(result.rows.map(row=>row.collaborator).sort(),[
    'QA One','Quality One','Implant One','Success One','Training One'
  ].sort());
  assert.deepEqual(result.sectors.sort(),[
    'Testes (QA)','Qualidade','Implantação','Sucesso do Cliente','Treinamento'
  ].sort());
});

test('administrative preview cannot widen a collaborator-restricted management profile', async () => {
  const profile = {...intelligence,sectors:['Qualidade'],collaborator_names:['Quality One']};
  const result = await dashboardReport(
    {period:'day',date:'2026-12-08',recipientId:profile.id},
    {
      source:async()=>appointments,
      recipients:async()=>[profile],
      holidays:async()=>new Set(),
      state:async()=>({completed:true}),
      recentCoverage:async()=>({ready:true,lastSuccess:'2026-12-08T12:00:00.000Z'}),
      norm:value=>String(value??'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').trim().toLowerCase(),
      today:()=> '2026-12-08'
    }
  );
  assert.deepEqual(result.rows.map(row=>row.collaborator),['Quality One']);
});
