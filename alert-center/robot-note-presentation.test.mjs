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
