import { publicConfig, verifyAccess, json } from '../_session.js';

export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { 'allow': 'GET, POST, OPTIONS', 'cache-control': 'no-store' }
    });
  }
  if (request.method === 'GET') {
    try {
      const config = publicConfig(env);
      return json({ url: config.url, key: config.key });
    } catch (error) {
      return json({ error: error.message || 'Configuração indisponível.' }, 503);
    }
  }
  if (request.method !== 'POST') {
    return json({ error: 'Método não permitido.' }, 405);
  }
  const result = await verifyAccess(request, env);
  return json(result.status === 200
    ? { authenticated: true, email: result.email }
    : { authenticated: false, error: result.error }, result.status);
}
