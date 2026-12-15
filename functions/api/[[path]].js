import { json } from '../_session.js';

export async function onRequest({ request }) {
  return json({
    ok: false,
    error: 'Esta API ainda não foi habilitada no backend isolado de homologação.',
    method: request.method
  }, 503);
}
