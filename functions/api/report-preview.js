import { publicConfig, verifyAccess, json } from '../_session.js';

const MAX_BODY_BYTES = 32000;
const MAX_RESPONSE_BYTES = 2000000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const DATE = /^\\d{4}-\\d{2}-\\d{2}$/;

async function readPayload(request) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) throw Object.assign(new Error('Solicitação excede o limite permitido.'), { status: 413 });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    throw Object.assign(new Error('Solicitação excede o limite permitido.'), { status: 413 });
  }
  let payload;
  try { payload = JSON.parse(raw); } catch { throw Object.assign(new Error('JSON inválido.'), { status: 400 }); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw Object.assign(new Error('Envie um objeto JSON válido.'), { status: 400 });
  }
  return payload;
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') {
    return json({ error: 'Método não permitido.' }, 405);
  }

  const access = await verifyAccess(request, env);
  if (access.status !== 200) return json({ error: access.error }, access.status);

  try {
    const payload = await readPayload(request);
    const recipientId = String(payload.recipientId || '');
    const kind = String(payload.kind || 'daily');
    const referenceDate = payload.referenceDate == null ? '' : String(payload.referenceDate);

    if (!UUID.test(recipientId)) return json({ error: 'Destinatário inválido.' }, 400);
    if (!['daily', 'weekly'].includes(kind)) return json({ error: 'Tipo de relatório inválido.' }, 400);
    if (referenceDate && (!DATE.test(referenceDate) ||
        !Number.isFinite(Date.parse(referenceDate)) ||
        new Date(referenceDate + 'T00:00:00Z').toISOString().slice(0, 10) !== referenceDate)) {
      return json({ error: 'Data de referência inválida.' }, 400);
    }

    const config = publicConfig(env);
    const bearer = request.headers.get('authorization');
    const response = await fetch(config.url + '/functions/v1/audit-email-dispatch', {
      method: 'POST',
      headers: {
        apikey: config.key,
        Authorization: bearer,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        action: 'preview_audit',
        recipientId,
        kind,
        ...(referenceDate ? { referenceDate } : {}),
        previewOnly: true,
        generateAttachments: false
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(90000)
    });

    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_RESPONSE_BYTES) {
      return json({ error: 'Prévia excedeu o limite de resposta.' }, 502);
    }
    let result;
    try { result = raw ? JSON.parse(raw) : {}; }
    catch { return json({ error: 'Serviço de relatórios retornou uma resposta inválida.' }, 502); }

    // A rota apenas encaminha preview_audit. Nunca encaminha ações de envio,
    // geração de anexos, cron ou gravação de dispatch.
    return json(result, response.status);
  } catch (error) {
    const status = [400, 413].includes(error.status) ? error.status : 502;
    return json({ error: status === 502 ? 'Não foi possível gerar a prévia do relatório.' : error.message }, status);
  }
}
