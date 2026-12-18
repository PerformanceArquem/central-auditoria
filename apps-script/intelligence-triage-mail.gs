/* Extensão isolada de envio da Triagem da Inteligência. Somente corpo HTML/texto. */
function arquemTriageAction_(d) {
  try { return arquemTriageActionInner_(d); }
  catch (e) {
    console.error('Triagem HTML: ' + String(e.message));
    return { sucesso: false, erro: 'Triagem HTML: ' + String(e.message).slice(0, 240) };
  }
}

function arquemTriageActionInner_(d) {
  const p = d && d.report;
  if (!p || p.schema !== 'arquem-triage-v1' || !Array.isArray(p.items)) throw Error('Relatório de triagem inválido');
  if (p.items.length > 500 || p.metrics?.total !== p.items.length) throw Error('Lista integral inconsistente');

  const expected = ['zanona@arquem.com.br', 'inteligencia.gerencia@arquem.com.br', 'canestraro@arquem.com.br'];
  const cc = Array.isArray(d.cc) ? d.cc.map(x => String(x || '').trim().toLowerCase()) : [];
  const validCc = cc.length <= 10 && new Set(cc).size === cc.length &&
    cc.every(x => /^[a-z0-9._%+-]+@arquem\.com\.br$/.test(x) && x !== d.email);
  const validBody = typeof d.assunto === 'string' && d.assunto.trim().length > 2 &&
    typeof d.texto === 'string' && d.texto.trim().length > 10 &&
    typeof d.html === 'string' && d.html.trim().length > 30 && d.html.length <= 250000;

  if (d.action === 'triage_validate_html_only') {
    if (d.email && expected.indexOf(d.email) < 0) throw Error('Destinatário fora da lista autorizada');
    if (d.manual === true && !validCc) throw Error('Cópias corporativas inválidas');
    if (!validBody) throw Error('Corpo HTML/texto incompleto');
    const requiredQuota = d.manual === true ? 1 : 3;
    if (MailApp.getRemainingDailyQuota() < requiredQuota) throw Error('Cota corporativa insuficiente');
    return {
      sucesso: true, sent: false, mailReady: true, htmlReady: true,
      htmlOnly: true, attachments: 0, rows: p.items.length,
      manualReady: d.manual === true
    };
  }

  if (d.action === 'triage_send_html_only') {
    if (expected.indexOf(d.email) < 0 || !validBody) throw Error('Destinatário ou conteúdo inválido');
    const scheduledKey = 'intelligence-triage:' + p.date + ':' + d.email;
    const manualPrefix = 'intelligence-triage-manual:' + p.date + ':' + d.email + ':';
    const manualSuffix = String(d.dispatchKey || '').startsWith(manualPrefix)
      ? String(d.dispatchKey).slice(manualPrefix.length) : '';
    const validManualKey = d.manual === true && /^[a-f0-9]{64}$/.test(manualSuffix);
    if (d.dispatchKey !== scheduledKey && !validManualKey) throw Error('Chave de envio inválida');
    if (d.manual === true && !validCc) throw Error('Cópias corporativas inválidas');
    if (MailApp.getRemainingDailyQuota() < 1) throw Error('Cota corporativa insuficiente');

    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const digest = Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, d.dispatchKey)
      ).replace(/=/g, '').slice(0, 20);
      const marker = 'ARQTRIAGE' + digest;
      const property = 'TRIAGE_' + digest;
      const props = PropertiesService.getScriptProperties();
      const previous = props.getProperty(property);
      if (previous && previous.indexOf('sent:') === 0) {
        return { sucesso: true, attachments: 0, providerId: previous.slice(5), accepted: true, deduplicated: true };
      }
      if (previous) throw Error('Disparo já iniciado; conferir Gmail antes de repetir');

      props.setProperty(property, new Date().toISOString());
      const message = {
        to: d.email,
        subject: d.assunto,
        body: d.texto + '\n\nRegistro: ' + marker,
        htmlBody: d.html + '<p style="color:#777;font-size:10px">Registro: ' + marker + '</p>',
        name: 'Central de Auditoria'
      };
      if (cc.length) message.cc = cc.join(',');
      MailApp.sendEmail(message);

      const providerId = 'mailapp:' + digest;
      props.setProperty(property, 'sent:' + providerId);
      return { sucesso: true, attachments: 0, providerId, accepted: true };
    } finally {
      lock.releaseLock();
    }
  }

  if (d.action === 'triage_validate' || d.action === 'triage_send') {
    throw Error('Fluxo legado desativado; utilize a prévia e o envio HTML-only.');
  }
  throw Error('Ação de triagem não suportada');
}
