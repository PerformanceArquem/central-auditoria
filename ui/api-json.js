(() => {
  async function readApiJson(response, context = 'API') {
    if (!response || typeof response.text !== 'function') {
      throw new Error(context + ': resposta HTTP indisponível.');
    }

    const raw = await response.text();
    const contentType = response.headers?.get?.('content-type') || '';
    let payload = null;
    let invalidJson = false;

    if (raw.trim()) {
      try {
        payload = JSON.parse(raw);
      } catch {
        invalidJson = true;
      }
    }

    if (!response.ok) {
      const message = payload && typeof payload.error === 'string' && payload.error.trim()
        ? payload.error
        : context + ' indisponível (HTTP ' + response.status + ').';
      throw new Error(message);
    }

    if (!raw.trim()) {
      throw new Error(context + ' retornou uma resposta vazia. O serviço de autenticação está indisponível.');
    }

    if (!/json/i.test(contentType)) {
      throw new Error(context + ' não respondeu em JSON (HTTP ' + response.status + ').');
    }

    if (invalidJson || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error(context + ' retornou JSON inválido. Atualize a página e tente novamente.');
    }

    return payload;
  }

  Object.defineProperty(window, 'tmReadApiJson', {
    value: readApiJson,
    configurable: false,
    enumerable: false,
    writable: false
  });
})();
