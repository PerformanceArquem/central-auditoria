import { onRequest as authRoute } from './routes/auth.js';
import { onRequest as publicConfigRoute } from './routes/public-config.js';
import { onRequest as movideskRoute } from './routes/movidesk.js';
import { onRequest as forecastVariancesRoute } from './routes/audit-forecast-variances.js';
import { onRequest as ticketLookupRoute } from './routes/audit-ticket-lookup.js';
import { jsonResponse } from '../lib/cloudflare-supabase-config.js';

const routes = new Map([
  ['/api/auth', authRoute],
  ['/api/public-config', publicConfigRoute],
  ['/api/movidesk', movideskRoute],
  ['/api/audit-forecast-variances', forecastVariancesRoute],
  ['/api/audit-ticket-lookup', ticketLookupRoute]
]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const handler = routes.get(url.pathname);
      if (!handler) {
        return jsonResponse({ ok: false, error: 'Rota não encontrada.' }, 404);
      }

      try {
        return await handler({
          request,
          env,
          params: {},
          waitUntil: promise => ctx.waitUntil(promise),
          passThroughOnException: () => ctx.passThroughOnException()
        });
      } catch {
        return jsonResponse({ ok: false, error: 'Serviço temporariamente indisponível.' }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
