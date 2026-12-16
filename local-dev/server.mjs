import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ENV_FILE = resolve(ROOT, '.env.local');
const TEST_EMAIL = 'homologacao@arquem.test';
const MAX_BODY = 1_000_000;

function loadLocalEnv(source) {
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim().replace(/^\uFEFF/, '');
    if (!line || line.startsWith('#')) continue;
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] ??= value;
  }
}

const envText = await readFile(ENV_FILE, 'utf8').catch(() => null);
if (!envText) {
  console.error('Arquivo .env.local ausente. Execute primeiro local-dev/configure.ps1.');
  process.exit(1);
}
loadLocalEnv(envText);

const supabaseUrl = process.env.SUPABASE_URL || '';
const anonKey = process.env.SUPABASE_ANON_KEY || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const allowedEmails = (process.env.SUPABASE_ALLOWED_EMAILS || '')
  .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);

let parsedSupabaseUrl;
try { parsedSupabaseUrl = new URL(supabaseUrl); } catch {}
if (process.env.HOMOLOGATION_LOCAL !== 'true' ||
    !parsedSupabaseUrl ||
    parsedSupabaseUrl.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(parsedSupabaseUrl.hostname) ||
    parsedSupabaseUrl.port !== '54321' ||
    !anonKey || !serviceKey ||
    allowedEmails.length !== 1 || allowedEmails[0] !== TEST_EMAIL) {
  console.error('Configuração recusada: este servidor aceita somente Supabase local e o usuário fictício homologacao@arquem.test.');
  process.exit(1);
}

let ticketManager;
try {
  const module = await import(new URL('../api/ticket-manager.js', import.meta.url));
  ticketManager = module.default;
  if (typeof ticketManager !== 'function') throw new Error('Handler do Ticket Manager inválido');
} catch (error) {
  console.error('Não foi possível carregar o handler local do Ticket Manager: ' + error.message);
  process.exit(1);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf'
};

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

async function readRequestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Corpo excede 1 MB'), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return undefined;
  const raw = Buffer.concat(chunks).toString('utf8');
  const contentType = String(req.headers['content-type'] || '');
  if (contentType.includes('application/json')) {
    try { return JSON.parse(raw); }
    catch { throw Object.assign(new Error('JSON inválido'), { status: 400 }); }
  }
  return raw;
}

function responseAdapter(nodeResponse) {
  let statusCode = 200;
  return {
    setHeader(name, value) { nodeResponse.setHeader(name, value); },
    status(code) { statusCode = code; return this; },
    json(data) {
      if (nodeResponse.headersSent) return this;
      nodeResponse.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      nodeResponse.end(JSON.stringify(data));
      return this;
    },
    end(data = '') {
      if (!nodeResponse.headersSent) nodeResponse.writeHead(statusCode);
      nodeResponse.end(data);
      return this;
    },
    get headersSent() { return nodeResponse.headersSent; }
  };
}

async function handleAuth(req, res) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!match) return json(res, 401, { authenticated: false, error: 'Entre com a conta fictícia de homologação.' });
  try {
    const response = await fetch(supabaseUrl + '/auth/v1/user', {
      headers: { apikey: anonKey, Authorization: 'Bearer ' + match[1] },
      signal: AbortSignal.timeout(8_000)
    });
    if (!response.ok) return json(res, 401, { authenticated: false, error: 'Sessão local inválida ou expirada.' });
    const user = await response.json();
    if (user?.is_anonymous || String(user?.email || '').toLowerCase() !== TEST_EMAIL) {
      return json(res, 403, { authenticated: false, error: 'Somente a conta fictícia de homologação é permitida.' });
    }
    return json(res, 200, { authenticated: true, email: TEST_EMAIL });
  } catch {
    return json(res, 503, { authenticated: false, error: 'Supabase local indisponível.' });
  }
}

async function serveStatic(res, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); }
  catch { return json(res, 400, { error: 'Caminho inválido.' }); }

  const segments = decoded.split('/').filter(Boolean);
  const blocked = new Set(['api', 'supabase', 'local-dev', '.git', '.vercel', 'node_modules']);
  if (segments.some(part => part.startsWith('.') || blocked.has(part))) {
    return json(res, 404, { error: 'Não encontrado.' });
  }

  const relative = segments.length ? segments.join('/') : 'index.html';
  const filePath = resolve(ROOT, relative);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + sep)) {
    return json(res, 404, { error: 'Não encontrado.' });
  }

  try {
    const info = await stat(filePath);
    if (!info.isFile()) return json(res, 404, { error: 'Não encontrado.' });
    const body = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': body.length
    });
    res.end(body);
  } catch {
    json(res, 404, { error: 'Arquivo não encontrado.' });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1:3000');
  try {
    if (url.pathname === '/api/public-config' && req.method === 'GET') {
      return json(res, 200, { supabaseUrl, supabaseAnonKey: anonKey });
    }

    if (url.pathname === '/api/auth' && req.method === 'POST') {
      return await handleAuth(req, res);
    }

    if (url.pathname === '/api/ticket-manager' && ['GET', 'POST'].includes(req.method)) {
      const query = Object.fromEntries(url.searchParams.entries());
      if (query.monitoria) return json(res, 503, { error: 'Monitoria está desativada nesta primeira homologação local.' });
      const body = await readRequestBody(req);
      const requestAdapter = {
        method: req.method,
        query,
        headers: req.headers,
        body
      };
      return await ticketManager(requestAdapter, responseAdapter(res));
    }

    if (url.pathname.startsWith('/api/')) {
      return json(res, 503, {
        error: 'Endpoint desativado na homologação local. Movidesk, Zenvia, IA, e-mails e demais integrações externas não são executados.'
      });
    }

    if (!['GET', 'HEAD'].includes(req.method)) {
      return json(res, 405, { error: 'Método não permitido.' });
    }
    return await serveStatic(res, url.pathname);
  } catch (error) {
    if (!res.headersSent) json(res, error.status || 500, { error: error.status === 400 || error.status === 413 ? error.message : 'Falha no servidor local.' });
  }
});

const port = 3000;
server.listen(port, '127.0.0.1', () => {
  console.log('Central de Auditoria — homologação local');
  console.log('Abra: http://127.0.0.1:' + port);
  console.log('Supabase: ' + supabaseUrl);
  console.log('Modo restrito: apenas localhost, Ticket Manager e conta fictícia.');
  console.log('Movidesk, Zenvia, IA, e-mails e demais endpoints externos estão bloqueados.');
});
