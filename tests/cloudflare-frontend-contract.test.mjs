import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const index = read('../index.html');
const worker = read('../workers/index.js');
const configRoute = read('../workers/routes/public-config.js');
const authRoute = read('../workers/routes/auth.js');
const movideskRoute = read('../workers/routes/movidesk.js');
const forecastRoute = read('../workers/routes/audit-forecast-variances.js');
const lookupRoute = read('../workers/routes/audit-ticket-lookup.js');
const legacyAuth = read('../api/_session.js');
const legacyMovidesk = read('../api/movidesk.js');
const legacyPublicConfig = read('../api/public-config.js');

test('browser bootstrap and Cloudflare public-config preserve the existing frontend contract', () => {
  assert.match(index, /fetch\('\/api\/public-config'/);
  assert.match(index, /createClient\(config\.supabaseUrl,\s*config\.supabaseAnonKey/);
  assert.match(configRoute, /supabaseUrl:\s*config\.url/);
  assert.match(configRoute, /supabaseAnonKey:\s*config\.key/);
  assert.match(legacyPublicConfig, /supabaseUrl,/);
  assert.match(legacyPublicConfig, /supabaseAnonKey/);
});

test('active browser login remains Supabase email/password; legacy auth endpoint is not silently substituted', () => {
  assert.match(index, /client\.auth\.signInWithPassword\(\{\s*email\s*,\s*password\s*\}\)/);
  assert.match(index, /\['\/api\/auth', '\/api\/movidesk'\]\.includes\(target\.pathname\)/);
  assert.equal([...index.matchAll(/fetch\(['"]\/api\/auth['"]/g)].length, 0);
  assert.match(authRoute, /email_verified\s*===\s*true/);
  assert.match(legacyAuth, /identity\.provider\s*===\s*'google'/);
  assert.match(authRoute, /email:\s*ALLOWED_GOOGLE_EMAIL/);
});

test('Movidesk browser requests retain the six supported query parameters and array response', () => {
  for (const key of ['$select', '$expand', '$filter', '$orderby', '$top', '$skip']) {
    assert.ok(index.includes(key), 'frontend uses ' + key);
    assert.ok(legacyMovidesk.includes("'" + key + "'"), 'Vercel endpoint allowed ' + key);
    assert.ok(movideskRoute.includes("'" + key + "'"), 'Worker endpoint allowed ' + key);
  }
  assert.match(index, /\/api\/movidesk\?/);
  assert.match(index, /if\(r\.status===429\)\{const e=new Error\('Limite da API Movidesk atingido\./);
  assert.match(index, /A sincronização foi interrompida para evitar novas chamadas/);
  assert.match(legacyMovidesk, /return respond\(res, 200, data\)/);
  assert.match(movideskRoute, /return jsonResponse\(data, 200/);
  assert.match(movideskRoute, /MAX_PAGE_SIZE = 100/);
  assert.match(movideskRoute, /MAX_SKIP = 1000000/);
});

test('forecast variance route returns every field consumed by the browser', () => {
  assert.match(index, /result\.ok!==true\|\|!Array\.isArray\(result\.items\)/);
  for (const field of ['id', 'subject', 'client', 'sector', 'status', 'pl', 'h', 'percentage', 'src', 'confidence', 'evidence']) {
    assert.match(forecastRoute, new RegExp('\\b' + field + ':'));
  }
  assert.match(forecastRoute, /ok:\s*true/);
  assert.match(forecastRoute, /items/);
  assert.match(forecastRoute, /AUDIT_FORECAST_RATE_LIMIT/);
});

test('ticket lookup route matches the Projetos tab request and response shape', () => {
  assert.match(index, /fetch\('\/api\/audit-ticket-lookup\?id='/);
  assert.match(index, /result\.found&&result\.ticket\?\.id===id/);
  assert.match(lookupRoute, /found:\s*true/);
  assert.match(lookupRoute, /ticket:\s*\{/);
  for (const field of ['id', 'subject', 'client', 'status']) {
    assert.match(lookupRoute, new RegExp('\\b' + field + ':'));
  }
  assert.match(lookupRoute, /found:\s*false,\s*id/);
  assert.match(lookupRoute, /AUDIT_LOOKUP_RATE_LIMIT/);
});

test('Worker route allowlist contains only the five reviewed API endpoints', () => {
  for (const path of ['/api/auth', '/api/public-config', '/api/movidesk', '/api/audit-forecast-variances', '/api/audit-ticket-lookup']) {
    assert.ok(worker.includes("['" + path + "'"), 'missing Worker route ' + path);
  }
  assert.doesNotMatch(worker, /production-flow|ticket-manager|voice-reconciliation|audit-production-metrics|audit-direct-comparisons/);
});

test('current Worker config is a local preview smoke config, not the complete application asset package', () => {
  const config = read('../wrangler.worker.toml');
  assert.match(config, /directory = "\.\/cloudflare-preview"/);
  assert.match(config, /run_worker_first = \["\/api\/\*"\]/);
  assert.match(config, /cpu_ms = 10/);
  assert.match(config, /subrequests = 20/);
});


test('explicit frontend asset dependency set exists before any Cloudflare bundle is assembled', () => {
  const assets = [
    'ui/theme.js', 'ui/workspace.css', 'ui/theme.css', 'ui/dashboard.css', 'ui/workspace.js',
    'ai-reports.js', 'ui/ticket-inspection.mjs', 'ui/live-management-dashboard.mjs',
    'ui/ura-periods.js', 'ui/ura-recording.js', 'monitoria-official-export.js',
    'monitoria-ui.js', 'monitoria-packages.js', 'alert-center/preview.html',
    'intelligence-triage.js', 'production-flow.js', 'email-delivery-control.js',
    'email-report-catalog.js',
    'lib/ticket-manager-insights.mjs', 'lib/sector-traceability.mjs',
    'lib/preventive-risk-radar.mjs', 'lib/ticket-inspection.mjs',
    'lib/live-management-dashboard.mjs', 'lib/ticket-delay-risk.mjs',
    'monitoria-chat-view.js', 'monitoria-chat-pdf.js', 'monitoria-evidence-download.js',
    'monitoria-selection.js', 'monitoria-manual.js', 'monitoria-unified-layout.js',
    'alert-center/engine.mjs', 'alert-center/robot-dashboard.mjs', 'alert-center/robot-triage.mjs',
    'alert-center/triage-auth.mjs', 'alert-center/triage-message.mjs', 'alert-center/schedule.mjs',
    'alert-center/recipient-test.mjs', 'alert-center/trigger-preview.mjs',
    'alert-center/daily-integration.mjs', 'alert-center/appointments.mjs',
    'alert-center/triage-history.mjs', 'alert-center/daily-adapter.mjs',
    'alert-center/report-exclusions.mjs'
  ];
  for (const asset of assets) {
    assert.doesNotThrow(() => read('../' + asset), 'missing frontend dependency: ' + asset);
  }
});
