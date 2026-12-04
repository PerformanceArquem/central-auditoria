import { upstream, publishableKey } from './config.js';

const form = document.getElementById('login');
const message = document.getElementById('status');
const button = form.querySelector('button');
const password = document.getElementById('password');
const consultas = document.getElementById('consultas');
const acompanhamento = document.getElementById('acompanhamento');
const historicoStatus = document.getElementById('historico-status');
const historico = document.getElementById('historico');
const registros = historico.tBodies[0];
const ticketForm = document.getElementById('ticket-form');
const ticketInput = document.getElementById('ticket-id');
const ticketStatus = document.getElementById('ticket-status');
const ticketResult = document.getElementById('ticket-result');
const ticketButton = ticketForm.querySelector('button');
let accessToken = null;
const hora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short',
});
const situacoes = { sent: 'Aceito pelo provedor', failed: 'Falha', processing: 'Em processamento', pending: 'Pendente' };

function dataLocal(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? hora.format(time) : '—';
}

function limpar() {
  accessToken = null;
  consultas.hidden = true;
  historico.hidden = true;
  registros.replaceChildren();
  acompanhamento.textContent = '';
  historicoStatus.textContent = '';
  ticketForm.reset();
  ticketResult.replaceChildren();
  ticketStatus.textContent = '';
}

document.getElementById('sair').addEventListener('click', () => {
  limpar();
  message.textContent = 'Resultados removidos da tela.';
});

ticketForm.addEventListener('submit', async event => {
  event.preventDefault();
  ticketResult.replaceChildren();
  if (!accessToken) {
    ticketStatus.textContent = 'Entre novamente para consultar.';
    return;
  }
  const id = ticketInput.value.trim();
  if (!/^\d{1,12}$/.test(id)) {
    ticketStatus.textContent = 'Informe um número de chamado válido.';
    return;
  }
  ticketButton.disabled = true;
  ticketStatus.textContent = 'Consultando chamado…';
  try {
    const response = await fetch(upstream + '/functions/v1/audit-ticket-lookup?id=' + encodeURIComponent(id), {
      cache: 'no-store',
      headers: { apikey: publishableKey, Authorization: 'Bearer ' + accessToken },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível consultar o chamado.');
    if (!data.found) {
      ticketStatus.textContent = 'Nenhum chamado encontrado com esse número.';
      return;
    }
    const fields = [['Chamado', data.ticket.id], ['Assunto', data.ticket.subject], ['Cliente', data.ticket.client], ['Situação', data.ticket.status]];
    for (const [label, value] of fields) {
      const p = document.createElement('p');
      const strong = document.createElement('strong');
      strong.textContent = label + ': ';
      p.append(strong, document.createTextNode(value || '—'));
      ticketResult.append(p);
    }
    ticketStatus.textContent = 'Consulta concluída.';
  } catch (error) {
    ticketStatus.textContent = error.message || 'Consulta indisponível; tente novamente.';
  } finally {
    ticketButton.disabled = false;
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  limpar();
  const body = JSON.stringify({
    email: document.getElementById('email').value.trim(),
    password: password.value,
  });
  password.value = '';
  button.disabled = true;
  message.textContent = 'Validando acesso e consultando…';
  try {
    const login = await fetch(upstream + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: publishableKey },
      body,
    });
    const session = await login.json();
    if (!login.ok || typeof session.access_token !== 'string') throw new Error('Não foi possível entrar. Confira seu acesso oficial.');
    accessToken = session.access_token;
    const consultar = async (path, converter) => {
      const response = await fetch(upstream + '/rest/v1/' + path, { cache: 'no-store', headers: { apikey: publishableKey, Authorization: 'Bearer ' + accessToken } });
      const data = await response.json();
      if (!response.ok) throw new Error('Consulta indisponível para esta conta.');
      return converter(data);
    };
    const [config, logs] = await Promise.allSettled([
      consultar('audit_ticket_followup_policy?select=interval_days,max_reminders&id=eq.1&limit=1', ([row]) => {
        if (!row) throw new Error('Configuração indisponível para esta conta.');
        return { intervalo: row.interval_days, maximo: row.max_reminders };
      }),
      consultar('audit_email_sector_dispatches?select=created_at,report_kind,status,sent_at,attempt_count&order=created_at.desc&limit=30', rows => ({ registros: rows })),
    ]);
    acompanhamento.textContent = config.status === 'fulfilled'
      ? 'Intervalo em dias: ' + config.value.intervalo + '. Limite de lembretes: ' + config.value.maximo + '.'
      : 'Configuração indisponível para esta conta.';
    if (logs.status === 'fulfilled') {
      const rows = logs.value.registros;
      historicoStatus.textContent = rows.length
        ? 'Últimos ' + rows.length + ' registros disponíveis.'
        : 'Nenhum registro disponível para esta conta.';
      for (const row of rows) {
        const tr = registros.insertRow();
        for (const value of [
          dataLocal(row.created_at), row.report_kind, situacoes[row.status] ?? row.status,
          dataLocal(row.sent_at), row.attempt_count,
        ]) tr.insertCell().textContent = value ?? '—';
      }
      historico.hidden = rows.length === 0;
    } else {
      historicoStatus.textContent = logs.reason.message;
    }
    consultas.hidden = false;
    message.textContent = 'Login confirmado.';
  } catch (error) {
    accessToken = null;
    message.textContent = error.message || 'Não foi possível concluir a consulta.';
  } finally {
    button.disabled = false;
  }
});
