import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const helperSource = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/audit-email-dispatch/support-balancete-policy.ts', import.meta.url), 'utf8'));
const {isAuthorizedSupportBalanceteRecipient} = await import('data:text/javascript;base64,' + Buffer.from(helperSource).toString('base64'));
const dispatchSource = readFileSync(new URL('../supabase/functions/audit-email-dispatch/index.ts', import.meta.url), 'utf8');

const carla = {
  id:'40752b0b-c2a4-4031-9496-733b6f846d76',
  email:'financeiro@arquem.com.br', scope:'sector', sectors:['Suporte'],
  collaborator_name:null, collaborator_names:[]
};
const keila = {
  id:'6fef9b8a-cd33-4ef3-8d78-30e07ba1b4e2',
  email:'inteligencia.gerencia@arquem.com.br', scope:'sector', sectors:['Suporte'],
  collaborator_name:null, collaborator_names:[]
};

test('allows only the registered Carla and Keila Support team balancete profiles', () => {
  assert.equal(isAuthorizedSupportBalanceteRecipient(carla), true);
  assert.equal(isAuthorizedSupportBalanceteRecipient(keila), true);
});

test('does not expand collective sector permission to other recipients, sectors or scopes', () => {
  assert.equal(isAuthorizedSupportBalanceteRecipient({...keila, email:'other@arquem.com.br'}), false);
  assert.equal(isAuthorizedSupportBalanceteRecipient({...keila, id:'8f150a28-df5f-4c53-872f-ca753556d576'}), false);
  assert.equal(isAuthorizedSupportBalanceteRecipient({...keila, scope:'management'}), false);
  assert.equal(isAuthorizedSupportBalanceteRecipient({...keila, sectors:['Suporte','Produção']}), false);
  assert.equal(isAuthorizedSupportBalanceteRecipient({...keila, collaborator_names:['Bruno O.']}), false);
});

test('official report builder uses the narrow Support allowlist instead of a global sector bypass', () => {
  assert.match(dispatchSource, /isAuthorizedSupportBalanceteRecipient\(rec\)/);
  assert.match(dispatchSource, /!authorizedSupportBalancete && !authorizedSingleManual && E\('REPORT_ALLOW_SECTOR_EMAIL'\) !== 'true'/);
});

test('homologation SQL prepares the five Intelligence sectors and a separate Keila Support profile', () => {
  const sql = readFileSync(new URL('../ops/sql/homologation-keila-support-intelligence-balancetes.sql', import.meta.url), 'utf8');
  for (const sector of ['Testes (QA)', 'Qualidade', 'Implantação', 'Sucesso do Cliente', 'Treinamento']) {
    assert.ok(sql.includes(sector), 'missing sector: ' + sector);
  }
  assert.match(sql, /Keila — Balancete do Suporte/);
  assert.match(sql, /Keila — Balancete da Inteligência/);
  assert.match(sql, /40752b0b-c2a4-4031-9496-733b6f846d76/);
  assert.match(sql, /e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d/);
});

test('SQL changes only the intended Intelligence balancete and preserves Keila Production Flow', () => {
  const sql = readFileSync(new URL('../ops/sql/homologation-keila-support-intelligence-balancetes.sql', import.meta.url), 'utf8');
  const updateStart = sql.indexOf('UPDATE public.audit_email_recipients');
  const updateEnd = sql.indexOf('GET DIAGNOSTICS v_updated', updateStart);
  assert.ok(updateStart >= 0 && updateEnd > updateStart, 'expected a bounded Intelligence profile update');
  const update = sql.slice(updateStart, updateEnd);

  assert.ok(update.includes("WHERE id = 'e8dd72ee-0c53-49ec-9a5e-6a771c6e3c2d'::uuid"));
  assert.ok(update.includes("scope = 'management'"));
  assert.ok(update.includes('collaborator_name = NULL'));
  assert.ok(update.includes('collaborator_names = ARRAY[]::text[]'));
  assert.ok(!update.includes('a5329710-dd63-4bfd-bbd3-dc23e0efc8f0'));
  assert.doesNotMatch(update, /daily_enabled\s*=|weekly_enabled\s*=|monthly_enabled\s*=|annual_enabled\s*=|allowed_report_types\s*=/);

  assert.ok(sql.includes("source.id = '40752b0b-c2a4-4031-9496-733b6f846d76'::uuid"));
  assert.ok(sql.includes('IF EXISTS (') && sql.includes('WHERE id = v_support_id'));
});
