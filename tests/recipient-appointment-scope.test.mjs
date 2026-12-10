import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const helperSource = stripTypeScriptTypes(readFileSync(
  new URL('../supabase/functions/audit-email-dispatch/recipient-appointment-scope.ts', import.meta.url), 'utf8'
));
const {selectRecipientAppointments,recipientScopeMatches} = await import(
  'data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64')
);
const dispatchSource = readFileSync(
  new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8'
);

const rows = [
  {id:1, sector:'Testes (QA)', collaborator_name:'QA One'},
  {id:2, sector:'Qualidade', collaborator_name:'Quality One'},
  {id:3, sector:'Implantação', collaborator_name:'Implant One'},
  {id:4, sector:'Sucesso do Cliente', collaborator_name:'Success One'},
  {id:5, sector:'Treinamento', collaborator_name:'Training One'},
  {id:6, sector:'Suporte', collaborator_name:'Support One'},
  {id:7, sector:'Produção', collaborator_name:'Production One'},
  {id:8, sector:'Comercial', collaborator_name:'Sales One'}
];

test('Intelligence management balancete selects only the five configured sectors', () => {
  const recipient = {
    scope:'management',
    sectors:['Testes (QA)','Qualidade','Implantação','Sucesso do Cliente','Treinamento'],
    collaborator_name:null,
    collaborator_names:[]
  };
  assert.deepEqual(
    selectRecipientAppointments(recipient, rows).map(row => row.id),
    [1,2,3,4,5]
  );
});

test('Support collective balancete selects Support only and excludes Production and other sectors', () => {
  const recipient = {
    scope:'sector',
    sector:'Suporte',
    sectors:['Suporte'],
    collaborator_name:null,
    collaborator_names:[]
  };
  assert.deepEqual(
    selectRecipientAppointments(recipient, rows).map(row => row.id),
    [6]
  );
});

test('legacy Sucesso sector maps only to Movidesk Sucesso do Cliente', () => {
  const recipient = {scope:'management',sectors:['Sucesso'],collaborator_names:[]};
  assert.deepEqual(
    selectRecipientAppointments(recipient, rows).map(row => row.id),
    [4]
  );
});

test('accent normalization preserves matches for configured sector labels', () => {
  const recipient = {scope:'management',sectors:['Implantacao','Qualidade'],collaborator_names:[]};
  assert.deepEqual(
    selectRecipientAppointments(recipient, rows).map(row => row.id),
    [2,3]
  );
});

test('explicit collaborator filters remain restrictive inside an allowed sector', () => {
  const recipient = {
    scope:'management',
    sectors:['Qualidade'],
    collaborator_names:['Quality One']
  };
  const expanded = [...rows,{id:9,sector:'Qualidade',collaborator_name:'Quality Two'}];
  assert.deepEqual(
    selectRecipientAppointments(recipient, expanded).map(row => row.id),
    [2]
  );
});

test('management recipient without configured sectors retains its existing all-sector behavior', () => {
  const recipient = {scope:'management',sectors:[],collaborator_names:[]};
  assert.deepEqual(
    selectRecipientAppointments(recipient, rows).map(row => row.id),
    [1,2,3,4,5,6,7,8]
  );
});

test('shared recipient scope matches are consistent for tickets and appointments', () => {
  const recipient = {
    scope:'management',
    sectors:['Testes (QA)','Qualidade','Implantação','Sucesso do Cliente','Treinamento'],
    collaborator_names:[]
  };
  for (const sector of recipient.sectors) {
    assert.equal(recipientScopeMatches(recipient,sector,'Any Owner'),true);
  }
  for (const sector of ['Suporte','Produção','Comercial']) {
    assert.equal(recipientScopeMatches(recipient,sector,'Any Owner'),false);
  }
});

test('shared scope matcher preserves individual owner filters and management-wide legacy behavior', () => {
  const individual = {scope:'sector',sectors:['Suporte'],collaborator_names:['Support One']};
  assert.equal(recipientScopeMatches(individual,'Suporte','Support One'),true);
  assert.equal(recipientScopeMatches(individual,'Suporte','Support Two'),false);
  assert.equal(recipientScopeMatches(individual,'Produção','Support One'),false);
  assert.equal(recipientScopeMatches({scope:'management',sectors:[],collaborator_names:[]},'Produção','Any Owner'),true);
});

test('official report builder uses the tested recipient selector', () => {
  assert.ok(dispatchSource.includes('selectRecipientAppointments(rec, appts)'));
});
