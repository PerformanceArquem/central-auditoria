type Row = Record<string, any>;
type Env = (name: string) => string;
type DirectoryData = { names: Map<string, string>; supportNames: string[] };
const emptyDirectory = (): DirectoryData => ({ names: new Map<string, string>(), supportNames: [] });
const BASE = "https://voice-api.zenvia.com";
const PAGE = 200;
const MAX_PAGES = 20;
const validDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const status = (value: unknown) => String(value || "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const attended = (value: unknown) => ["atendida", "atendido", "answered", "completada"].includes(status(value));
const missed = (value: unknown) => ["sem resposta", "nao atendida", "nao atendido", "nao_atendida",
  "ocupado", "ocupada", "congestionado", "falha", "cancelada", "cancelado",
  "nao existe", "failed", "busy", "no answer"].includes(status(value));
const dateOf = (row: Row) => String(row.data_inicio || row.data_criacao || row.destino?.data_inicio || "").slice(0, 10);
const seconds = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
};
const measuredSeconds = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
};
const talkSeconds = (leg: Row) => {
  const value = measuredSeconds(leg?.duracao_falada_segundos);
  if (value !== null) return value;
  const text = leg?.duracao_falada;
  if (typeof text !== "string" || !/^\d{1,3}:[0-5]\d:[0-5]\d$/.test(text)) return null;
  const [hours, minutes, secs] = text.split(":").map(Number);
  return hours * 3600 + minutes * 60 + secs;
};
const requestJson = async (url: URL | string, headers: Record<string, string>, http: typeof fetch) => {
  const response = await http(url, { method: "GET", headers, signal: AbortSignal.timeout(50000), redirect: "error" });
  if (!response.ok) throw new Error("Consulta Zenvia indisponível (HTTP " + response.status + ")");
  return await response.json();
};
async function extensionNames(base: string, key: string, token: string, http: typeof fetch): Promise<DirectoryData> {
  const headers = { apikey: key, Authorization: "Bearer " + key };
  const recipientsPromise = requestJson(
    base + "/rest/v1/audit_email_recipients?select=email,collaborator_name,collaborator_names,sector,active&sector=eq.Suporte&active=eq.true&limit=50",
    headers, http
  ).catch(() => null);
  const directoryRows: Row[] = [];
  const directoryStart = "2000-01-01";
  const directoryEnd = new Date().toISOString().slice(0, 10);
  let offset = 0;
  let complete = false;
  // Zenvia requires a creation-date range for its ramal directory and caps each page at 200.
  // The broad start date keeps older, still-used ramais in the lookup; stop only on a short page.
  for (let page = 0; page <= MAX_PAGES; page++) {
    const url = new URL(BASE + "/ramal/relatorio");
    url.searchParams.set("data_inicio", directoryStart);
    url.searchParams.set("data_fim", directoryEnd);
    url.searchParams.set("posicao", String(offset));
    url.searchParams.set("limite", String(PAGE));
    const body = await requestJson(url, { "Access-Token": token, Accept: "application/json" }, http);
    if (body?.sucesso === false || !Array.isArray(body?.dados?.relatorio) || body.dados.relatorio.length > PAGE)
      throw new Error("Cadastro de ramais incompatível");
    const rows = body.dados.relatorio;
    directoryRows.push(...rows);
    if (rows.length < PAGE) {
      complete = true;
      break;
    }
    if (page === MAX_PAGES) break;
    offset += rows.length;
  }
  if (!complete) throw new Error("Cadastro de ramais excede o limite seguro de paginação");
  const recipients = await recipientsPromise;
  if (Array.isArray(recipients) && recipients.length >= 50)
    throw new Error("Cadastro ativo do Suporte excede o limite seguro de leitura");
  const supportNames = Array.isArray(recipients) ? recipients.flatMap((item: Row) => {
    if (String(item.sector || "").trim().toLowerCase() !== "suporte" || item.active !== true) return [];
    const values = [
      ...(Array.isArray(item.collaborator_names) ? item.collaborator_names : []),
      item.collaborator_name
    ];
    return values.filter((value: unknown): value is string =>
      typeof value === "string" && value.trim().length > 0
    );
  }) : [];
  const canonicalPerson = (value: unknown) => String(value || "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const names = new Map<string, string>();
  for (const row of directoryRows) {
    const id = String(row.id || "");
    if (!/^\d{1,12}$/.test(id)) continue;
    const login = String(row.login || "").trim().toLowerCase();
    const person = Array.isArray(recipients) ? recipients.find((item: Row) =>
      String(item.email || "").trim().toLowerCase() === login) : null;
    const loginKey = canonicalPerson(login.split("@")[0]);
    // Only an exact normalized match maps a Zenvia login to the approved Support roster.
    // Nicknames and partial-name guesses are deliberately not used.
    const rosterName = supportNames.find(name => canonicalPerson(name) === loginKey);
    const label = String(row.nome || row.nome_exibicao || row.name ||
      rosterName || person?.collaborator_name || person?.name || "").trim();
    const fallback = login.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\p{L}/gu, (letter: string) => letter.toUpperCase());
    if (label || fallback) names.set(id, (label || fallback).replace(/[\r\n\t]/g, " ").slice(0, 80));
  }
  return { names, supportNames: [...new Set(supportNames)] };
}

/** Read-only Zenvia aggregation for one inclusive window of at most 31 calendar days. */
export async function collectZenviaWindow(
  from: string, to: string, env: Env, http: typeof fetch = fetch,
  directoryNames?: Promise<DirectoryData>
) {
  const startMs = Date.parse(from + "T12:00:00Z");
  const endMs = Date.parse(to + "T12:00:00Z");
  if (!validDay(from) || !validDay(to) || endMs < startMs || endMs - startMs > 30 * 86400000)
    throw new Error("Período Zenvia inválido (máximo de 31 dias)");
  const base = String(env("SUPABASE_URL") || "").replace(/\/$/, "");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const token = env("ZENVIA_VOICE_ACCESS_TOKEN");
  if (!/^https:\/\//.test(base) || !key || !token) throw new Error("Integração Zenvia não configurada no Supabase");

  const fetchAll = async (path: string) => {
    const all: Row[] = [];
    let offset = 0;
    // Some documented Zenvia report responses omit dados.total. In that case,
    // a short page is the end marker; a full page requires another offset probe.
    for (let page = 0; page <= MAX_PAGES; page++) {
      const url = new URL(BASE + path);
      url.searchParams.set("data_inicio", from);
      url.searchParams.set("data_fim", to);
      url.searchParams.set("posicao", String(offset));
      url.searchParams.set("limite", String(PAGE));
      const body = await requestJson(url, { "Access-Token": token, Accept: "application/json" }, http);
      if (body?.sucesso === false || !Array.isArray(body?.dados?.relatorio))
        throw new Error("Formato de relatório Zenvia não reconhecido");
      const rows = body.dados.relatorio;
      if (rows.length > PAGE) throw new Error("Página Zenvia excede o limite solicitado");
      all.push(...rows);
      const rawTotal = body.dados.total;
      const hasTotal = rawTotal !== undefined && rawTotal !== null && rawTotal !== "";
      if (hasTotal) {
        const total = Number(rawTotal);
        if (!Number.isInteger(total) || total < 0 || total > PAGE * MAX_PAGES)
          throw new Error("Total inválido na paginação Zenvia");
        if (offset + rows.length >= total) return all;
        if (!rows.length) throw new Error("Paginação Zenvia incompleta");
      } else if (rows.length < PAGE) {
        return all;
      } else if (page === MAX_PAGES) {
        throw new Error("Relatório Zenvia excede o limite seguro; reduza o período");
      }
      offset += rows.length;
    }
    throw new Error("Relatório Zenvia excede o limite seguro; reduza o período");
  };

  const queueId = String(env("ZENVIA_VOICE_QUEUE_ID") || "").trim();
  const queueConfigured = /^[1-9]\d{0,11}$/.test(queueId);
  const [outbound, inbound, queueRows] = await Promise.all([
    fetchAll("/chamada/relatorio"), fetchAll("/did/relatorio"),
    queueConfigured ? fetchAll("/fila/" + queueId + "/relatorio") : Promise.resolve(null)
  ]);
  const summary: Row = { total: 0, inbound: 0, outbound: 0, answered: 0, unanswered: 0,
    inProgress: 0, unclassified: 0, durationSeconds: 0, talkSeconds: 0, tmaSeconds: null,
    tmaSamples: 0, tmaMissingSamples: 0 };
  const supportMetrics: Row = { total: 0, inbound: 0, outbound: 0, answered: 0, unanswered: 0,
    inProgress: 0, unclassified: 0, talkSeconds: 0, tmaSeconds: null, tmaSamples: 0, tmaMissingSamples: 0 };
  const configuredRaw = String(env("ZENVIA_SUPPORT_EXTENSION_IDS") || "").trim();
  const ids = configuredRaw ? configuredRaw.split(",").map(value => value.trim()) : [];
  const supportValid = ids.length > 0 && ids.length <= 100 &&
    ids.every(value => /^\d{1,12}$/.test(value)) && new Set(ids).size === ids.length;
  const supportSet = supportValid ? new Set(ids) : null;
  const seen = new Set<string>();
  const days = new Map<string, Row>();
  const extensions = new Map<string, Row>();
  let validTalkSamples = 0;
  let missingTalkSamples = 0;

  for (const [direction, rows] of [["outbound", outbound], ["inbound", inbound]] as [string, Row[]][]) {
    for (const call of rows) {
      const identity = String(call.id ?? "");
      if (identity) {
        const unique = direction + ":" + identity;
        if (seen.has(unique)) continue;
        seen.add(unique);
      }
      const date = dateOf(call);
      if (!validDay(date) || date < from || date > to) continue;
      const leg = direction === "outbound" ? call.destino || {} : call;
      const isAnswered = attended(leg.status);
      const inProgress = call.ativa === true || call.ativa === 1 || call.ativo === true ||
        call.ativo === 1 || status(call.status_geral) === "curso";
      const kind = inProgress ? "inProgress" : isAnswered ? "answered" :
        missed(leg.status) ? "unanswered" : "unclassified";
      const duration = seconds(leg.duracao_segundos);
      const talk = talkSeconds(leg);
      summary.total++;
      summary[direction]++;
      summary[kind]++;
      if (kind === "answered") {
        summary.durationSeconds += duration;
        if (talk === null) missingTalkSamples++;
        else { validTalkSamples++; summary.talkSeconds += talk; }
      }
      const daily = days.get(date) || { date, total: 0, answered: 0, unanswered: 0, inProgress: 0, unclassified: 0 };
      daily.total++; daily[kind]++; days.set(date, daily);
      const extension = String(direction === "outbound" ? call.ramal_id_origem || "" : call.ramal_id || "").trim();
      if (supportSet?.has(extension)) {
        supportMetrics.total++; supportMetrics[direction]++; supportMetrics[kind]++;
        if (kind === "answered") {
          if (talk === null) supportMetrics.tmaMissingSamples++;
          else { supportMetrics.tmaSamples++; supportMetrics.talkSeconds += talk; }
        }
      }
      if (/^\d{1,12}$/.test(extension)) {
        const person = extensions.get(extension) || { extension, total: 0, answered: 0, unanswered: 0,
          inProgress: 0, unclassified: 0, talkSeconds: 0, missingTalkSamples: 0 };
        person.total++; person[kind]++;
        if (kind === "answered") {
          if (talk === null) person.missingTalkSamples++;
          else person.talkSeconds += talk;
        }
        extensions.set(extension, person);
      }
    }
  }
  summary.tmaSamples = validTalkSamples;
  summary.tmaMissingSamples = missingTalkSamples;
  summary.tmaSeconds = validTalkSamples ? Math.round(summary.talkSeconds / validTalkSamples) : null;
  summary.talkCoverageComplete = summary.answered > 0 && missingTalkSamples === 0;
  supportMetrics.tmaSeconds = supportMetrics.tmaSamples ?
    Math.round(supportMetrics.talkSeconds / supportMetrics.tmaSamples) : null;
  supportMetrics.talkCoverageComplete = supportMetrics.answered > 0 && supportMetrics.tmaMissingSamples === 0;

  const queue: Row = { configured: queueConfigured, queueId: queueConfigured ? queueId : null,
    calls: null, waitSampleCount: 0, waitTotalSeconds: null, tmeSeconds: null,
    missingWaitSamples: null, waitCoverageComplete: false };
  if (queueRows) {
    const unique = new Map<string, Row>();
    for (const row of queueRows) {
      const id = String(row.id ?? "");
      if (id && unique.has(id)) continue;
      if (id) unique.set(id, row);
      else unique.set("row:" + unique.size, row);
    }
    const selected = [...unique.values()].filter(row => {
      const date = dateOf(row);
      return validDay(date) && date >= from && date <= to;
    });
    queue.calls = selected.length;
    let waitSum = 0;
    let missing = 0;
    for (const row of selected) {
      const raw = row.tempo_espera;
      if (raw == null || raw === "") { missing++; continue; }
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) { missing++; continue; }
      waitSum += value;
      queue.waitSampleCount++;
    }
    queue.missingWaitSamples = missing;
    queue.waitTotalSeconds = waitSum;
    queue.tmeSeconds = queue.waitSampleCount ? Math.round(waitSum / queue.waitSampleCount) : null;
    queue.waitCoverageComplete = selected.length > 0 && missing === 0;
    summary.tmeSeconds = queue.tmeSeconds;
  }

  const directory = supportSet
    ? await (directoryNames ?? extensionNames(base, key, token, http).catch(() => emptyDirectory()))
    : emptyDirectory();
  for (const person of extensions.values()) person.name = directory.names.get(person.extension) || "Nome não cadastrado";
  return {
    ok: true, provider: "Zenvia Voice", from, to,
    summary,
    support: { configured: !!supportSet, scope: supportSet ? "Ramais do Suporte homologados" : "Não homologado",
      metrics: supportSet ? supportMetrics : null },
    supportRoster: directory.supportNames,
    queue,
    byDay: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    // Only emit explicitly configured Support extensions for the individual Support report.
    byExtension: supportSet ? [...extensions.values()].filter(person => supportSet.has(person.extension)).sort((a, b) => b.total - a.total) : [],
    limitations: [
      queueConfigured ? "TME disponível somente com cobertura integral de tempo_espera na fila configurada" : "TME indisponível: ID da fila não configurado no servidor",
      "TMA calculado somente sobre chamadas atendidas com duração falada disponível; cobertura parcial explicitada por amostras",
      "Chamadas em andamento e com status desconhecido não são classificadas como não atendidas",
      "Nenhum número, áudio ou gravação é exposto"
    ]
  };
}


/**
 * Reuse the small Support directory lookup across the 31-day windows of one
 * report. A collector instance must be scoped to a single report invocation.
 * No module-global cache is used, so roster changes are visible on the next run.
 */
export function createZenviaWindowCollector(env: Env, http: typeof fetch = fetch) {
  let directoryNames: Promise<DirectoryData> | undefined;
  return async (from: string, to: string) => {
    const configured = String(env("ZENVIA_SUPPORT_EXTENSION_IDS") || "").trim();
    if (configured && !directoryNames) {
      const rawBase = String(env("SUPABASE_URL") || "");
      const base = rawBase.endsWith("/") ? rawBase.slice(0, -1) : rawBase;
      const key = env("SUPABASE_SERVICE_ROLE_KEY");
      const token = env("ZENVIA_VOICE_ACCESS_TOKEN");
      if (base && key && token) {
        directoryNames = extensionNames(base, key, token, http)
          .catch(() => emptyDirectory());
      } else {
        directoryNames = Promise.resolve(emptyDirectory());
      }
    }
    return collectZenviaWindow(from, to, env, http, directoryNames);
  };
}
