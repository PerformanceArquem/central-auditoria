import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const handler=read('lib/monitoria-reviews-handler.js');
const migration=read('supabase/migrations/20261216190000_monitoria_block_ineligible_scores.sql');
const reports=read('supabase/functions/audit-ai-reports/index.ts');
const incremental=read('supabase/functions/movidesk-incremental-sync/index.ts');
const recent=read('supabase/functions/movidesk-recent-appointments/index.ts');

test('pontuacao oficial depende de ticket Movidesk existente e nao marcado como excluido',()=>{
 assert.match(handler,/function ticketEligibility\\(auth,channel,sourceId\\)/);
 assert.match(handler,/channel!=='chat'/);
 assert.match(handler,/deletedFlag\\(ticket\\.payload\\.isDeleted\\)\\|\\|deletedFlag\\(ticket\\.payload\\.deleted\\)/);
 assert.match(migration,/before insert or update on public\\.audit_monitoria_reviews/);
 assert.match(migration,/new\\.channel is distinct from 'chat'/);
 assert.match(migration,/coalesce\\(new\\.source_id, ''\\)/);
 assert.match(migration,/for share/i);
 assert.match(migration,/jsonb_typeof\\(v_payload\\) <> 'object'/);
});

test('trigger SQL bloqueia aprovacao e revisao de voz sem vinculo Movidesk e rejeita canal nulo',()=>{
 assert.match(migration,/new\\.review_status <> 'approved' and new\\.score_approved is null/);
 assert.match(migration,/new\\.channel is distinct from 'chat'/);
 assert.match(migration,/raise exception 'Pontuacao oficial exige chamado Movidesk elegivel'/);
 assert.match(handler,/officialScoreBlocked:review\\.channel==='voice'/);
});

test('elegibilidade nao depende de apontamento de horas',()=>{
 assert.match(handler,/function ticketEligibility/);
 assert.doesNotMatch(handler,/audit_direct_appointments.*is_valid.*eq\\.true/);
 assert.match(migration,/elegibilidade da monitoria depende do chamado, nao de apontamento de horas/);
});

test('alertas e relatorios omitem reviews inelegiveis',()=>{
 assert.match(handler,/filterEligibleReviewRows\\(auth,result,a=>a\\.audit_monitoria_reviews\\)/);
 assert.match(handler,/eligibleAlerts/);
 assert.match(handler,/filterEligibleReviewRows/);
 assert.match(reports,/is_valid=eq\\.true/);
 assert.match(reports,/deletedFlag\\(payload\\.isDeleted\\)/);
});

test('sincronizacao reconhece flags explicitas de exclusao sem apagar historico',()=>{
 assert.match(incremental,/row\\.isDeleted,row\\.deleted/);
 assert.match(incremental,/movidesk_ticket_deleted/);
 assert.match(incremental,/movidesk_action_deleted/);
 assert.match(recent,/r\\.isDeleted,r\\.deleted/);
 assert.match(recent,/is_valid:false/);
 assert.match(recent,/String\\(a\\.id\\?\\?index\\)/);
 assert.doesNotMatch(incremental,/method:\\s*['"]DELETE['"]/);
 assert.doesNotMatch(recent,/method:\\s*['"]DELETE['"]/);
});
