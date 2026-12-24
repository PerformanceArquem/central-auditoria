import test from 'node:test';
import assert from 'node:assert/strict';
import {robotNotePresentation} from './robot-note-presentation.mjs';

test('preview uses the same humanized copy and strips internal correlation markers',()=>{
 const raw=[
  'Olá, equipe! Tudo bem?',
  '',
  'Na conferência deste chamado, identificamos os seguintes pontos:',
  '• Está na fila da Qualidade há 4 dias úteis, desde 18/12/2026.',
  '• Está há 3 dias úteis sem registro de acompanhamento, com último registro em 19/12/2026.',
  '',
  'Poderia, por gentileza, atualizar o andamento do chamado e informar os próximos passos?',
  '',
  'Se precisar de apoio para dar continuidade, estamos à disposição.',
  'Agradecemos pela parceria!',
  'Alan — Qualidade | Ticket Manager',
  '',
  'CENTRAL-ROBOT-NOTE:12345:2026-12-23'
 ].join('\n');
 const result=robotNotePresentation(raw);
 assert.match(result.visible,/Passando para acompanharmos juntos este chamado/);
 assert.match(result.visible,/Você poderia compartilhar como está o status atual/);
 assert.match(result.visible,/Obrigado pela parceria\./);
 assert.doesNotMatch(result.visible,/CENTRAL-ROBOT-NOTE/);
 assert.match(result.html,/<p>/);
 assert.match(result.html,/<!--CENTRAL-ROBOT-NOTE:12345:2026-12-23-->/);
});

test('preview escapes HTML supplied by ticket text',()=>{
 const result=robotNotePresentation('Olá!\n\n<script>alert(1)</script>');
 assert.doesNotMatch(result.html,/<script>/);
 assert.match(result.html,/&lt;script&gt;/);
});

import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

test('Alert Center exposes only a read-only robot note preview action',async()=>{
 const html=await readFile(new URL('./preview.html',import.meta.url),'utf8');
 const start=html.indexOf("robotNotePreviewButton.addEventListener('click'");
 const end=html.indexOf('async function channelRequest(body)',start);
 assert.ok(start>=0&&end>start,'robot preview handler exists');
 const handler=html.slice(start,end);
 assert.match(handler,/functions\.invoke\('alert-center-robot-executor',\{body:\{mode:'read-only',ticketId\}\}\)/);
 assert.match(handler,/data\.deliveryEnabled!==false/);
 assert.match(handler,/plan\.channel!=='movidesk-internal'/);
 assert.doesNotMatch(handler,/mode:'execute'|ticket_charge_send|alert-center-email-dispatch/);
 assert.match(html,/<section id="robot-note-preview">/);
});
