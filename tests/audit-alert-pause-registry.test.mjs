import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sql=readFileSync(new URL('../ops/register-alert-cron-in-email-pause.sql',import.meta.url),'utf8');

test('the six-sector alert cron is registered in the central pause/resume list',()=>{
 assert.match(sql,/insert into public\.audit_email_delivery_jobs\(job_id,job_name,enabled_on_resume\)\s*values\(16,'audit-alert-email-six-sectors',true\)/i);
 assert.match(sql,/where saved\.job_id in \(4,9,11,12,13,14,16\)/i);
 assert.match(sql,/active\s*:=\s*\(?not\s+p_paused\s+and\s+j\.enabled_on_resume\)?/i);
});

test('the existing cron is synchronized to the current global pause without changing that pause',()=>{
 assert.match(sql,/select paused into strict current_paused/i);
 assert.match(sql,/active:=not current_paused/i);
 assert.doesNotMatch(sql,/update public\.audit_email_delivery_control\s+set\s+paused\s*=\s*false/i);
 assert.doesNotMatch(sql,/update public\.audit_email_delivery_control\s+set\s+paused\s*=\s*true/i);
});

test('the operational SQL does not create a second schedule or initiate email delivery',()=>{
 assert.doesNotMatch(sql,/cron\.schedule\s*\(/i);
 assert.doesNotMatch(sql,/net\.http_post\s*\(/i);
 assert.doesNotMatch(sql,/GMAIL_MAIL_SECRET|sendMail|action\s*:\s*['"]dispatch/i);
 assert.match(sql,/NÃO EXECUTAR DURANTE ESTA HOMOLOGAÇÃO/);
});
