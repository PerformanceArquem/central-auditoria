// Delivery metadata only. Do not track image loads or infer that an email was read.
export type ReceiptContext = {
  dispatchKey: string;
  recipientId?: unknown;
  recipientName?: unknown;
  from?: unknown;
  to?: unknown;
  source?: 'sector' | 'triage' | 'ticket_charge' | 'test';
};
type Db = (path: string, init?: RequestInit) => Promise<any>;
const bytesHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
export const hashReceiptToken = async (token: string) => bytesHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
export async function receiptToken(secret: string, dispatchKey: string) {
  if (!secret || !dispatchKey) throw new Error('Configuração do registro de entrega incompleta.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  return bytesHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('arquem-read-receipt-v1\\n'+dispatchKey)));
}
export function appendReceiptHtml(html: string, section: string) {
  if (!section) return html;
  const marker = /<\\/body\\s*>/i;
  return marker.test(html) ? html.replace(marker, section+'\\n</body>') : html+section;
}
export async function prepareReadReceipt(db: Db, secret: string, ctx: ReceiptContext, email: string, subject: string) {
  const token = await receiptToken(secret, ctx.dispatchKey);
  const tokenHash = await hashReceiptToken(token);
  const now = new Date();
  const rows = await db('audit_email_read_receipts?on_conflict=dispatch_key', {
    method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({dispatch_key:ctx.dispatchKey,token_hash:tokenHash,source:ctx.source||'sector',
      recipient_id:ctx.recipientId||null,recipient_name:String(ctx.recipientName||'Destinatário'),
      recipient_email:email,subject,period_from:ctx.from||null,period_to:ctx.to||null,
      expires_at:new Date(now.getTime()+90*86400000).toISOString()})
  });
  // Preserve prior delivery metadata and any explicit acknowledgement already recorded.
  const row = rows?.[0] || (await db('audit_email_read_receipts?dispatch_key=eq.'+encodeURIComponent(ctx.dispatchKey)+'&select=token_hash,recipient_email,expires_at&limit=1'))?.[0];
  if (!row || row.token_hash!==tokenHash || row.recipient_email!==email || Date.parse(row.expires_at)<=now.getTime())
    throw new Error('Não foi possível preparar o registro de entrega deste envio.');
  // No tracking pixel, remote image, or automatic open signal is added to the email.
  return {dispatchKey:ctx.dispatchKey,text:'',html:''};
}
export async function markReceiptDelivered(db: Db, dispatchKey: string) {
  await db('audit_email_read_receipts?dispatch_key=eq.'+encodeURIComponent(dispatchKey)+'&delivered_at=is.null', {
    method:'PATCH',body:JSON.stringify({delivered_at:new Date().toISOString()})
  });
}
