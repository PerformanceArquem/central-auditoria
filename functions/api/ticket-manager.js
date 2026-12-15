import { publicConfig, verifyAccess, json } from '../_session.js';

const MAX_BODY_TICKETS = 5;
const MAX_TICKET_BYTES = 250000;
const MAX_STATE_BYTES = 1000000;
const STATE_ID = 'shared';

function responseError(message, status) {
  return json({ error: message }, status);
}

async function readJson(request, maxBytes = MAX_TICKET_BYTES) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > maxBytes) throw Object.assign(new Error('Lote excede o limite permitido.'), { status: 413 });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw Object.assign(new Error('Lote excede o limite permitido.'), { status: 413 });
  }
  if (!raw.trim()) throw Object.assign(new Error('Corpo JSON vazio.'), { status: 400 });
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw Object.assign(new Error('Envie um objeto JSON válido.'), { status: 400 });
  }
}

async function database(env, path, { method = 'GET', body, prefer, maxBytes = MAX_TICKET_BYTES } = {}) {
  const config = publicConfig(env);
  const adminKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!adminKey) throw Object.assign(new Error('Backend de dados indisponível: secret administrativo não configurado no Preview.'), { status: 503 });

  const headers = {
    apikey: adminKey,
    Authorization: 'Bearer ' + adminKey,
    Accept: 'application/json'
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;

  let serialized;
  if (body !== undefined) {
    serialized = JSON.stringify(body, (key, value) => {
      if (key && typeof key === 'string' && typeof key.isWellFormed === 'function' && !key.isWellFormed()) {
        throw Object.assign(new Error('Nome de campo contém caractere incompleto.'), { status: 400 });
      }
      if (typeof value !== 'string') return value;
      const normalized = typeof value.toWellFormed === 'function' ? value.toWellFormed() : value;
      return normalized;
    });
    if (!serialized || new TextEncoder().encode(serialized).byteLength > maxBytes) {
      throw Object.assign(new Error(path.startsWith('tm_state?') ? 'Configurações compartilhadas excedem 1 MB.' : 'Lote excede o limite permitido.'), { status: 413 });
    }
  }
  const response = await fetch(config.url + '/rest/v1/' + path, {
    method,
    headers,
    body: serialized,
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  });
  const raw = await response.text();
  let result = null;
  try { result = raw ? JSON.parse(raw) : null; }
  catch { result = null; }
  if (!response.ok) {
    // Nunca registrar payload, credenciais ou dados pessoais dos chamados.
    console.error('ticket-manager database failure', {
      method,
      resource: path.split('?')[0],
      upstreamStatus: response.status
    });
    throw Object.assign(new Error('Falha ao acessar os dados compartilhados de homologação.'), { status: 502 });
  }
  return result;
}

export async function onRequest({ request, env }) {
  if (!['GET', 'POST'].includes(request.method)) {
    return new Response(JSON.stringify({ error: 'Método não permitido.' }), {
      status: 405,
      headers: { 'content-type': 'application/json; charset=utf-8', allow: 'GET, POST', 'cache-control': 'no-store' }
    });
  }

  const access = await verifyAccess(request, env);
  if (access.status !== 200) return responseError(access.error, access.status);

  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';

  // Os módulos de Monitoria continuam bloqueados nesta etapa da homologação.
  if (url.searchParams.has('monitoria')) {
    return responseError('Monitoria está desativada nesta primeira homologação local.', 503);
  }

  try {
    if (request.method === 'GET' && action === 'loadTickets') {
      const offset = Math.max(0, Math.min(1000000, Number.parseInt(url.searchParams.get('offset'), 10) || 0));
      const limit = Math.max(1, Math.min(150, Number.parseInt(url.searchParams.get('limit'), 10) || 150));
      const rows = await database(env, `tm_tickets?select=data&order=id.asc&offset=${offset}&limit=${limit}`);
      return json({ tickets: Array.isArray(rows) ? rows.map(row => row.data) : [] });
    }

    if (request.method === 'GET' && action === 'changes') {
      const since = url.searchParams.get('since') || '1970-01-01T00:00:00.000Z';
      if (!Number.isFinite(Date.parse(since))) return responseError('Data since inválida.', 400);
      const iso = new Date(since).toISOString();
      const rows = await database(env, `tm_tickets?select=data&updated_at=gt.${encodeURIComponent(iso)}&order=updated_at.asc&limit=1000`);
      return json({ tickets: Array.isArray(rows) ? rows.map(row => row.data) : [] });
    }

    if (request.method === 'GET' && action === 'loadState') {
      const rows = await database(env, `tm_state?select=state,updated_at&id=eq.${STATE_ID}&limit=1`);
      return json({ state: rows?.[0]?.state || {}, updated_at: rows?.[0]?.updated_at || null });
    }

    if (request.method === 'POST' && action === 'upsertTickets') {
      const body = await readJson(request, MAX_TICKET_BYTES);
      if (!Array.isArray(body.tickets) || body.tickets.length < 1 || body.tickets.length > MAX_BODY_TICKETS) {
        return responseError(`Envie de 1 a ${MAX_BODY_TICKETS} chamados por lote.`, 400);
      }
      const now = new Date().toISOString();
      const tickets = body.tickets.map(ticket => {
        if (!ticket || typeof ticket !== 'object' || Array.isArray(ticket)) {
          throw Object.assign(new Error('Ticket inválido.'), { status: 400 });
        }
        const id = String(ticket.id ?? '').trim();
        if (!id || id.length > 100) throw Object.assign(new Error('Ticket inválido.'), { status: 400 });
        return { id, data: ticket, updated_at: now };
      });
      await database(env, 'tm_tickets?on_conflict=id', {
        method: 'POST',
        body: tickets,
        prefer: 'resolution=merge-duplicates,return=minimal'
      });
      return json({ ok: true, count: tickets.length });
    }

    if (request.method === 'POST' && action === 'saveState') {
      const body = await readJson(request, MAX_STATE_BYTES);
      const state = body.state;
      if (!state || typeof state !== 'object' || Array.isArray(state)) {
        return responseError('Configurações inválidas.', 400);
      }
      const safe = {};
      for (const [key, value] of Object.entries(state)) {
        if (/^md_[a-z0-9_]+$/i.test(key) && !/token|key|secret|password|senha/i.test(key) && typeof value === 'string') {
          safe[key] = value;
        }
      }
      await database(env, 'tm_state?on_conflict=id', {
        method: 'POST',
        maxBytes: MAX_STATE_BYTES,
        body: [{ id: STATE_ID, state: safe, updated_at: new Date().toISOString() }],
        prefer: 'resolution=merge-duplicates,return=minimal'
      });
      return json({ ok: true });
    }

    return responseError('Ação não reconhecida ou método incorreto.', 400);
  } catch (error) {
    const status = [400, 413, 503].includes(error.status) ? error.status : 502;
    if (status === 502) console.error('ticket-manager request failed', { status });
    return responseError(status === 502 ? 'Falha ao acessar os dados compartilhados.' : error.message, status);
  }
}
