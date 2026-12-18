import { inspectTickets } from '../lib/ticket-inspection.mjs';

const allowedEmail = 'performance@arquem.com.br';
const clean = value => String(value ?? '').trim();
const fold = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const env = key => clean(process.env[key]);

function config() {
  const url = env('SUPABASE_URL').replace(/\/+$/, '');
  const publicKey = env('SUPABASE_PUBLISHABLE_KEY') || env('SUPABASE_ANON_KEY');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !publicKey || !serviceKey) {
    throw new Error('Consulta administrativa indisponível no servidor.');
  }
  const serviceHeaders = serviceKey.startsWith('sb_secret_')
    ? { apikey: serviceKey }
    : { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey };
  return { url, publicKey, serviceKey, serviceHeaders };
}

async function readJson(url, headers, timeout = 12000) {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeout),
    redirect: 'error'
  });
  if (!response.ok) throw new Error('Consulta interna indisponível (' + response.status + ').');
  return response.json();
}

async function requireAdmin(req, cfg) {
  const match = /^Bearer ([A-Za-z0-9._-]{1,16000})$/.exec(req.headers.authorization || '');
  if (!match) return { ok: false, status: 401, error: 'Entre no sistema para consultar a base sincronizada.' };
  const user = await readJson(cfg.url + '/auth/v1/user', {
    apikey: cfg.publicKey,
    Authorization: 'Bearer ' + match[1]
  }, 10000);
  const googleIdentity = (user.identities || []).some(identity =>
    identity.provider === 'google' &&
    identity.identity_data?.email_verified === true &&
    fold(identity.identity_data.email) === allowedEmail
  );
  if (user.is_anonymous || !user.email_confirmed_at ||
      fold(user.email) !== allowedEmail || !googleIdentity) {
    return { ok: false, status: 403, error: 'Esta conta não tem acesso à Central.' };
  }
  const aclUrl = new URL(cfg.url + '/rest/v1/audit_users');
  aclUrl.search = new URLSearchParams({
    select: 'role,is_active',
    user_id: 'eq.' + user.id,
    limit: '1'
  });
  const acl = await readJson(aclUrl, cfg.serviceHeaders);
  if (!Array.isArray(acl) || !acl.some(row => fold(row.role) === 'admin' && row.is_active === true)) {
    return { ok: false, status: 403, error: 'Consulta reservada a administradores ativos.' };
  }
  return { ok: true, userId: user.id };
}

function isClosed(payload, row) {
  const base = fold(payload.baseStatus);
  const status = fold(payload.status);
  return Boolean(row.closed_at_source || payload.closedIn || payload.resolvedIn) ||
    /^(closed|resolved|canceled|cancelled)$/.test(base) ||
    /fechad|resolvid|cancelad|concluid|encerrad|finalizad/.test(status);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  const id = clean(req.query?.id);
  if (!/^\d{1,12}$/.test(id)) return res.status(400).json({ ok: false, error: 'Número de chamado inválido.' });

  try {
    const cfg = config();
    const access = await requireAdmin(req, cfg);
    if (!access.ok) return res.status(access.status).json({ ok: false, error: access.error });

    const ticketUrl = new URL(cfg.url + '/rest/v1/audit_direct_tickets');
    ticketUrl.search = new URLSearchParams({
      select: 'ticket_id,payload,source_synced_at,closed_at_source,created_at_source',
      ticket_id: 'eq.' + id,
      limit: '1'
    });
    const rows = await readJson(ticketUrl, cfg.serviceHeaders);
    if (!Array.isArray(rows) || !rows.length) {
      return res.status(404).json({ ok: false, error: 'Chamado não encontrado na base sincronizada.' });
    }
    const row = rows[0];
    const payload = row.payload || {};

    const exclusionUrl = new URL(cfg.url + '/rest/v1/audit_reporting_excluded_ticket_ids');
    exclusionUrl.search = new URLSearchParams({ select: 'ticket_id', ticket_id: 'eq.' + id, limit: '1' });
    const exclusions = await readJson(exclusionUrl, cfg.serviceHeaders);
    if (payload.isDeleted === true || (Array.isArray(exclusions) && exclusions.length)) {
      return res.status(410).json({ ok: false, error: 'Chamado excluído da auditoria; a pontuação foi bloqueada.' });
    }

    if (isClosed(payload, row)) {
      return res.status(200).json({
        ok: true,
        sourceSyncedAt: row.source_synced_at || null,
        item: {
          id,
          closed: true,
          criticality: 'Encerrado',
          score: null,
          owner: clean(payload.owner) || 'Sem responsável',
          sector: clean(payload.ownerTeam) || 'Sem setor',
          forecastKnown: false,
          risk: null,
          findings: [],
          gaps: [],
          timeline: []
        },
        history: [],
        warnings: [],
        saved: false,
        storageEnabled: false
      });
    }

    const team = clean(payload.ownerTeam);
    const category = clean(payload.category);
    const service = clean(payload.serviceFirstLevel);
    const cohort = [row];
    const warnings = [];
    if (team && category && service) {
      const cohortUrl = new URL(cfg.url + '/rest/v1/audit_direct_tickets');
      cohortUrl.search = new URLSearchParams({
        select: 'ticket_id,payload,closed_at_source,created_at_source',
        'payload->>ownerTeam': 'eq.' + team,
        'payload->>category': 'eq.' + category,
        'payload->>serviceFirstLevel': 'eq.' + service,
        order: 'closed_at_source.desc.nullslast',
        limit: '500'
      });
      const historical = await readJson(cohortUrl, cfg.serviceHeaders, 15000);
      if (Array.isArray(historical)) {
        for (const candidate of historical) {
          if (String(candidate.ticket_id) !== id) cohort.push(candidate);
        }
        if (historical.length === 500) warnings.push('Histórico semelhante limitado a 500 registros; a cobertura pode ser parcial.');
      }
    } else {
      warnings.push('Sem setor, categoria ou serviço suficientes para comparar chamados semelhantes.');
    }

    const inspected = inspectTickets([row], {
      now: Date.now(),
      historicalTickets: cohort,
      clientCriticality: {}
    });
    if (!inspected.length) {
      return res.status(410).json({ ok: false, error: 'Chamado encerrado ou indisponível para pontuação.' });
    }
    const item = { ...inspected[0], closed: false };
    if (!item.timeline.length) warnings.push('Histórico de transferências não está completo na base sincronizada.');
    warnings.push('Esta consulta é somente leitura. O histórico persistente de fiscalizações está desativado.');
    return res.status(200).json({
      ok: true,
      sourceSyncedAt: row.source_synced_at || null,
      item,
      history: [],
      warnings,
      saved: false,
      storageEnabled: false
    });
  } catch (error) {
    const message = String(error?.message || 'Erro').slice(0, 180);
    return res.status(message.includes('Número') ? 400 : 503).json({
      ok: false,
      error: message.includes('Consulta interna') ? 'Não foi possível consultar a base sincronizada.' : message
    });
  }
}
