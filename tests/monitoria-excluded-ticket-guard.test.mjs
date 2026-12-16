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
 assert.ok(handler.includes('function ticketEligibility(auth,channel,sourceId)'));
 assert.ok(handler.includes("channel!=='chat'"));
 assert.ok(handler.includes('deletedFlag(ticket.payload.isDeleted)||deletedFlag(ticket.payload.deleted)'));
 assert.ok(migration.includes('before insert or update on public.audit_monitoria_reviews'));
 assert.ok(migration.includes("new.channel is distinct from 'chat'"));
 assert.ok(migration.includes("coalesce(new.source_id, '')"));
 assert.ok(migration.toLowerCase().includes('for share'));
 assert.ok(migration.includes("jsonb_typeof(v_payload) <> 'object'"));
});

test('trigger SQL bloqueia aprovacao e revisao de voz sem vinculo Movidesk e rejeita canal nulo',()=>{
 assert.ok(migration.includes("new.review_status <> 'approved' and new.score_approved is null"));
 assert.ok(migration.includes("new.channel is distinct from 'chat'"));
 assert.ok(migration.includes("raise exception 'Pontuacao oficial exige chamado Movidesk elegivel'"));
 assert.ok(handler.includes("officialScoreBlocked:review.channel==='voice'"));
});

test('elegibilidade nao depende de apontamento de horas',()=>{
 assert.ok(handler.includes('function ticketEligibility'));
 assert.ok(!/audit_direct_appointments.*is_valid.*eq\.true/.test(handler));
 assert.ok(migration.includes('elegibilidade da monitoria depende do chamado, nao de apontamento de horas'));
});

test('alertas e relatorios omitem reviews inelegiveis',()=>{
 assert.ok(handler.includes('filterEligibleReviewRows(auth,result,a=>a.audit_monitoria_reviews)'));
 assert.ok(handler.includes('eligibleAlerts'));
 assert.ok(handler.includes('filterEligibleReviewRows'));
 assert.ok(reports.includes('is_valid=eq.true'));
 assert.ok(reports.includes('deletedFlag(payload.isDeleted)'));
});

test('sincronizacao reconhece flags explicitas de exclusao sem apagar historico',()=>{
 assert.ok(incremental.includes('row.isDeleted,row.deleted'));
 assert.ok(incremental.includes('movidesk_ticket_deleted'));
 assert.ok(incremental.includes('movidesk_action_deleted'));
 assert.ok(recent.includes('r.isDeleted,r.deleted'));
 assert.ok(recent.includes('is_valid:false'));
 assert.ok(recent.includes('String(a.id??index)'));
 assert.ok(!/method:\s*['"]DELETE['"]/.test(incremental));
 assert.ok(!/method:\s*['"]DELETE['"]/.test(recent));
});
