/* Guardian + Email Layout Studio. Preview and drafting only; this module never sends email. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const panel = $("emailGuardianPanel");
  if (!panel || panel.dataset.initialized === "true") return;
  panel.dataset.initialized = "true";

  const state = {
    client: null,
    busy: false,
    health: null,
    recipients: [],
    layouts: [],
    config: null,
    selectedVersionId: "",
    realPreview: null
  };
  const defaults = {
    colors: {
      primary: "#102c4f",
      accent: "#2457d6",
      background: "#edf2f9",
      surface: "#ffffff",
      text: "#102b51",
      muted: "#64748b",
      border: "#dce5f0"
    },
    header: "solid",
    kpi: "soft",
    density: "comfortable",
    radius: 14,
    font: "Arial"
  };
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const dateBR = (value) => {
    if (!value) return "—";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short"
    }).format(d);
  };
  const dateISO = (d) => new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(d);
  const today = dateISO(new Date());
  const yesterday = dateISO(new Date(Date.now() - 86400000));
  const statusLabel = (value) => ({
    sent: "Aceito pelo provedor",
    failed: "Falhou",
    processing: "Em processamento",
    pending: "Pendente",
    ready: "Preparado",
    ok: "Saudável",
    info: "Ação concluída",
    warning: "Atenção",
    critical: "Crítico"
  }[String(value || "").toLowerCase()] || String(value || "—"));
  const badge = (value) => {
    const v = String(value || "info").toLowerCase();
    const cls = v === "critical" || v === "failed" ? "bad" :
      v === "warning" || v === "processing" ? "warn" :
      v === "ok" || v === "sent" || v === "published" ? "good" : "neutral";
    return '<span class="email-guardian-badge ' + cls + '">' + esc(statusLabel(v)) + "</span>";
  };
  const say = (message, isError) => {
    const el = $("emailGuardianStatus");
    if (!el) return;
    el.textContent = message;
    el.style.color = isError ? "#a11b1b" : "";
  };
  const setBusy = (value) => {
    state.busy = !!value;
    panel.querySelectorAll("[data-eg-action]").forEach((button) => {
      button.disabled = state.busy;
    });
  };
  const invoke = async (action, payload) => {
    const client = state.client || window.tmEmailAdminClient;
    if (!client) throw new Error("Sessão administrativa não encontrada. Faça login novamente.");
    state.client = client;
    const result = await client.functions.invoke("audit-email-guardian", {
      body: Object.assign({ action: action }, payload || {})
    });
    if (result.error) throw new Error(result.error.message || "Falha ao consultar o Guardian.");
    if (!result.data || result.data.ok !== true) throw new Error((result.data && result.data.error) || "Resposta inválida do Guardian.");
    return result.data;
  };
  const invokeEmailPreview = async (payload) => {
    const client = state.client || window.tmEmailAdminClient;
    if (!client) throw new Error("Sessão administrativa não encontrada. Faça login novamente.");
    const result = await client.functions.invoke("audit-email-dispatch", { body: payload });
    if (result.error) throw new Error(result.error.message || "Falha ao gerar a prévia do relatório.");
    if (!result.data || result.data.ok !== true || result.data.sent !== false) {
      throw new Error((result.data && result.data.error) || "A função não confirmou uma prévia sem envio.");
    }
    return result.data;
  };
  const copyConfig = () => JSON.parse(JSON.stringify(state.config || defaults));
  const normalise = (value) => {
    const x = value && typeof value === "object" ? value : defaults;
    const c = x.colors && typeof x.colors === "object" ? x.colors : defaults.colors;
    const color = (v, fallback) => /^#[0-9a-fA-F]{6}$/.test(String(v || "")) ? String(v).toLowerCase() : fallback;
    const oneOf = (v, values, fallback) => values.includes(v) ? v : fallback;
    return {
      colors: {
        primary: color(c.primary, defaults.colors.primary),
        accent: color(c.accent, defaults.colors.accent),
        background: color(c.background, defaults.colors.background),
        surface: color(c.surface, defaults.colors.surface),
        text: color(c.text, defaults.colors.text),
        muted: color(c.muted, defaults.colors.muted),
        border: color(c.border, defaults.colors.border)
      },
      header: oneOf(x.header, ["solid", "minimal"], "solid"),
      kpi: oneOf(x.kpi, ["soft", "outline", "compact"], "soft"),
      density: oneOf(x.density, ["comfortable", "compact"], "comfortable"),
      radius: [8, 10, 12, 14, 16].includes(Number(x.radius)) ? Number(x.radius) : 14,
      font: oneOf(x.font, ["Arial", "Verdana", "Tahoma", "Georgia"], "Arial")
    };
  };
  const colorFields = [
    ["primary", "Cor principal"], ["accent", "Cor de destaque"],
    ["background", "Fundo externo"], ["surface", "Fundo dos cartões"],
    ["text", "Texto"], ["muted", "Texto secundário"], ["border", "Bordas"]
  ];
  const renderEditor = () => {
    const c = normalise(state.config || defaults);
    state.config = c;
    $("emailGuardianColorControls").innerHTML = colorFields.map(([key, label]) =>
      '<label class="email-guardian-color"><span>' + esc(label) + '</span><input type="color" data-eg-color="' + key +
      '" value="' + esc(c.colors[key]) + '"><code>' + esc(c.colors[key]) + "</code></label>"
    ).join("");
    $("emailGuardianHeader").value = c.header;
    $("emailGuardianKpi").value = c.kpi;
    $("emailGuardianDensity").value = c.density;
    $("emailGuardianRadius").value = String(c.radius);
    $("emailGuardianFont").value = c.font;
  };
  const renderGuardian = () => {
    const h = state.health || {};
    const runs = h.guardian && h.guardian.recentRuns || [];
    const latest = h.guardian && h.guardian.latest;
    const email = h.email || {};
    const g = h.gemini || {};
    const latestEmail = latest && latest.summary && latest.summary.email || {};
    const layout = (h.layouts || []).find((x) => x.status === "published");
    $("emailGuardianKpis").innerHTML = [
      ["Situação do robô", latest ? badge(latest.severity) : "Sem execução registrada"],
      ["Última verificação", latest ? dateBR(latest.created_at) : "Aguardando primeira execução"],
      ["Envios aceitos hoje", String(latestEmail.sentToday || 0)],
      ["Falhas no histórico exibido", String((email.counts && email.counts.failed) || 0)],
      ["Gemini", g.enabled && g.configured ? badge("ok") : badge("warning")],
      ["Layout publicado", layout ? "v" + layout.version : "Padrão institucional"]
    ].map((x) => '<div class="card email-guardian-kpi"><small>' + esc(x[0]) + "</small><div>" + x[1] + "</div></div>").join("");

    const summary = latest && latest.summary || {};
    const jobs = summary.jobs || {};
    const rec = summary.reconciliation || {};
    const em = summary.email || {};
    const scheduleLabel = (job, expectedActive) => job
      ? ((job.active === expectedActive) ? "OK" : "Atenção") + " · " + (job.active ? "ativo" : "inativo") + " · " + (job.schedule || "sem agenda")
      : "Sem leitura";
    $("emailGuardianRunSummary").innerHTML =
      '<div class="email-guardian-grid">' +
      '<div><b>Movidesk · Job 6</b><p>' + esc(jobs.job6 ? (jobs.job6.active ? "Ativo" : "Inativo") + " · " + jobs.job6.schedule : "Sem leitura") + '</p><small>Última execução: ' + esc(dateBR(jobs.job6 && jobs.job6.lastRun)) + " · " + esc(jobs.job6 && jobs.job6.successes24h || 0) + " OK / " + esc(jobs.job6 && jobs.job6.failures24h || 0) + " falhas em 24h · status: " + esc(jobs.job6 && jobs.job6.lastStatus || "—") + "</small></div>" +
      '<div><b>Movidesk · Job 7</b><p>' + esc(jobs.job7 ? (jobs.job7.active ? "Ativo" : "Inativo") + " · " + jobs.job7.schedule : "Sem leitura") + '</p><small>Última execução: ' + esc(dateBR(jobs.job7 && jobs.job7.lastRun)) + " · " + esc(jobs.job7 && jobs.job7.successes24h || 0) + " OK / " + esc(jobs.job7 && jobs.job7.failures24h || 0) + " falhas em 24h · status: " + esc(jobs.job7 && jobs.job7.lastStatus || "—") + "</small></div>" +
      '<div><b>Conciliação recente</b><p>' + esc(rec.completed ? "Concluída" : "Em andamento") + ' · ' + esc(rec.nextOffset == null ? "—" : rec.nextOffset) + '</p><small>Último sucesso: ' + esc(dateBR(rec.lastSuccessAt)) + " · gate: " + esc(rec.emailGate || "—") + "</small></div>" +
      '<div><b>Relatórios</b><p>' + esc(em.preparedToday || 0) + " preparados hoje · " + esc(em.sentToday || 0) + ' aceitos hoje</p><small>' + esc(em.failedLast7d || 0) + " falha(s) de despacho/7d · " + esc(em.failedEmailJobsLast24h || 0) + " falha(s) do gerador/24h · " + esc(em.staleProcessingRecent || 0) + " processamento(s) recente(s) parado(s)</small></div>" +
      '<div><b>Agendamentos de e-mail</b><p>Disparo diário: ' + esc(scheduleLabel(jobs.emailDispatch, true)) + '</p><small>Preparação: ' + esc(scheduleLabel(jobs.emailPrepare, true)) + ' · Gerencial: ' + esc(scheduleLabel(jobs.emailManagement, true)) + ' · Nova tentativa: ' + esc(scheduleLabel(jobs.emailRetry, false)) + '</small></div>' +
      "</div>";

    const issues = latest && latest.issues || [];
    const actions = latest && latest.actions || [];
    $("emailGuardianIssues").innerHTML = issues.length
      ? '<ul class="email-guardian-list">' + issues.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>"
      : '<p class="subtle">Nenhum alerta na última verificação.</p>';
    $("emailGuardianActions").innerHTML = actions.length
      ? '<ul class="email-guardian-list">' + actions.map((x) => "<li>" + esc(x.change || x.type || JSON.stringify(x)) + "</li>").join("") + "</ul>"
      : '<p class="subtle">Nenhuma correção automática registrada na última verificação.</p>';

    $("emailGuardianRuns").innerHTML = runs.length ? runs.map((run) =>
      "<tr><td>" + esc(dateBR(run.created_at)) + "</td><td>" + badge(run.severity) + "</td><td>" +
      esc((run.issues || []).length) + "</td><td>" + esc((run.actions || []).length) + "</td><td>" +
      esc(run.summary && run.summary.reconciliation && (run.summary.reconciliation.nextOffset || 0)) + "</td></tr>"
    ).join("") : '<tr><td colspan="5">O primeiro ciclo agendado ainda não registrou execução.</td></tr>';

    const dispatches = email.recentDispatches || [];
    const recipientRows = state.recipients || [];
    const nameById = new Map(recipientRows.map((r) => [String(r.id), (r.name || r.email || "Destinatário")]));
    $("emailGuardianDispatches").innerHTML = dispatches.length ? dispatches.map((row) =>
      "<tr><td>" + esc(dateBR(row.created_at)) + "</td><td>" + esc(nameById.get(String(row.recipient_id)) || "Não identificado") +
      "</td><td>" + esc(row.report_kind) + "</td><td>" + esc((row.period_from || "—") + " a " + (row.period_to || "—")) +
      "</td><td>" + badge(row.status) + "</td><td>" + esc(dateBR(row.sent_at)) +
      "</td><td>" + esc(row.error_message || "—") + "</td></tr>"
    ).join("") : '<tr><td colspan="7">Nenhum registro recente de despacho.</td></tr>';
    const emailRuns = email.recentRuns || [];
    $("emailGuardianEmailRuns").innerHTML = emailRuns.length ? emailRuns.map((row) =>
      "<tr><td>" + esc(dateBR(row.created_at)) + "</td><td>" + esc(row.action || "—") + "</td><td>" +
      badge(row.ok ? "ok" : "failed") + "</td><td>" + esc(row.http_status || "—") + "</td><td>" +
      esc(typeof row.summary === "string" ? row.summary : JSON.stringify(row.summary || {})) + "</td></tr>"
    ).join("") : '<tr><td colspan="5">Nenhuma execução recente do gerador de relatórios.</td></tr>';

    $("emailGuardianGeminiStatus").textContent = g.enabled && g.configured
      ? "Gemini 2.5 Flash habilitado no servidor. A geração visual envia somente a descrição do estilo, não os dados do relatório."
      : "Gemini identificado no código, mas a chave ou a habilitação do servidor não está ativa. A edição manual e as prévias continuam disponíveis.";
    $("emailGuardianGeminiStatus").style.color = g.enabled && g.configured ? "#166534" : "#9a6700";
  };
  const renderVersions = () => {
    const rows = state.layouts || [];
    $("emailGuardianVersions").innerHTML = rows.length ? rows.map((row) =>
      "<tr><td>v" + esc(row.version) + "</td><td>" + esc(row.name) + "</td><td>" + badge(row.status) +
      "</td><td>" + esc(dateBR(row.created_at)) + "</td><td>" +
      (row.status === "published" ? "Em uso" : '<button type="button" class="s" data-eg-restore="' + esc(row.id) + '">Restaurar</button>') +
      "</td></tr>"
    ).join("") : '<tr><td colspan="5">Nenhuma versão encontrada.</td></tr>';
    const active = rows.find((r) => r.status === "published");
    const draft = rows.find((r) => r.status === "draft");
    state.selectedVersionId = (draft && draft.id) || (active && active.id) || "";
    if (draft) state.config = normalise(draft.config);
    else if (active) state.config = normalise(active.config);
    else state.config = normalise(defaults);
    renderEditor();
  };
  const load = async () => {
    if (state.busy) return;
    if (!$("emailGuardianReferenceDate").value) $("emailGuardianReferenceDate").value = yesterday;
    setBusy(true);
    say("Consultando o robô, registros de e-mail e configurações...");
    try {
      const client = window.tmEmailAdminClient;
      if (!client) throw new Error("Faça login como administrador para abrir o Guardian.");
      state.client = client;
      const access = await client.rpc("audit_is_email_admin");
      if (access.error || access.data !== true) throw new Error("Acesso reservado ao administrador ativo.");
      const [health, recipients, versions] = await Promise.all([
        invoke("health"),
        client.from("audit_email_recipients").select("id,name,email").eq("active", true).order("name"),
        invoke("layout_list")
      ]);
      if (recipients.error) throw recipients.error;
      state.health = health;
      state.recipients = recipients.data || [];
      const recipientSelect = $("emailGuardianRecipient");
      const previousRecipient = recipientSelect.value;
      recipientSelect.innerHTML = '<option value="">Selecione o destinatário</option>' + state.recipients.filter((r) => r.email).map((r) => '<option value="' + esc(r.id) + '">' + esc((r.name || r.email) + ' · ' + r.email) + '</option>').join('');
      if (previousRecipient && state.recipients.some((r) => String(r.id) === previousRecipient)) recipientSelect.value = previousRecipient;
      state.layouts = versions.layouts || [];
      renderGuardian();
      renderVersions();
      const geminiReady = health.gemini && health.gemini.enabled && health.gemini.configured;
      say("Painel atualizado. " + (geminiReady ? "Gemini habilitado." : "Editor manual disponível; Gemini ainda não foi confirmado como habilitado."));
    } catch (error) {
      say("Não foi possível carregar o módulo: " + error.message, true);
    } finally {
      setBusy(false);
    }
  };
  const refreshHealth = async () => {
    if (state.busy || !state.client) return;
    try {
      const health = await invoke("health");
      state.health = health;
      renderGuardian();
    } catch (error) {
      say("Falha ao atualizar o monitor: " + error.message, true);
    }
  };
  const updateConfigFromControls = () => {
    const c = copyConfig();
    c.header = $("emailGuardianHeader").value;
    c.kpi = $("emailGuardianKpi").value;
    c.density = $("emailGuardianDensity").value;
    c.radius = Number($("emailGuardianRadius").value);
    c.font = $("emailGuardianFont").value;
    panel.querySelectorAll("[data-eg-color]").forEach((input) => {
      c.colors[input.dataset.egColor] = input.value;
      const code = input.parentElement.querySelector("code");
      if (code) code.textContent = input.value;
    });
    state.config = normalise(c);
  };
  const showPreview = async (config) => {
    const result = await invoke("layout_preview", { config: normalise(config), name: "Prévia do estúdio de e-mails" });
    const frame = $("emailGuardianLayoutFrame");
    frame.srcdoc = result.html;
    $("emailGuardianLayoutTests").innerHTML = Object.entries(result.tests.checks || {}).map(([key, value]) =>
      '<span class="email-guardian-test ' + (value ? "pass" : "fail") + '">' + esc(key) + ": " + (value ? "OK" : "Falhou") + "</span>"
    ).join("");
    return result;
  };
  const loadRealPreview = async () => {
    const recipientId = $("emailGuardianRecipient").value;
    const referenceDate = $("emailGuardianReferenceDate").value;
    const kind = $("emailGuardianKind").value;
    if (!recipientId || !referenceDate) throw new Error("Selecione destinatário e data de referência.");
    say("Montando prévia real com os dados do relatório. Nenhum e-mail será enviado.");
    const data = await invokeEmailPreview({ action: "preview_audit", recipientId: recipientId, referenceDate: referenceDate, kind: kind });
    state.realPreview = data;
    $("emailGuardianRealFrame").srcdoc = data.html;
    $("emailGuardianRealFrame").style.display = "block";
    $("emailGuardianRealStatus").textContent = "Prévia de " + data.from + " a " + data.to + ". Confirmação de envio: não enviado.";
    $("emailGuardianRealMetrics").textContent = JSON.stringify(data.metrics || {}, null, 2);
  };

  $("emailGuardianOpen")?.addEventListener("click", () => {
    panel.classList.remove("hide");
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    load();
  });
  $("emailGuardianRefresh")?.addEventListener("click", load);
  $("emailGuardianGenerate")?.addEventListener("click", async () => {
    if (state.busy) return;
    const prompt = $("emailGuardianPrompt").value.trim();
    if (!prompt) return say("Descreva o estilo que deseja criar.", true);
    setBusy(true);
    try {
      say("Solicitando ao Gemini uma proposta apenas visual...");
      const result = await invoke("layout_generate", { prompt: prompt });
      state.config = normalise(result.config);
      state.layouts.unshift(result.draft);
      state.selectedVersionId = result.draft.id;
      renderEditor();
      $("emailGuardianLayoutFrame").srcdoc = result.previewHtml;
      renderVersions();
      say("Proposta do Gemini salva como rascunho. Revise a prévia antes de publicar.");
    } catch (error) {
      say(error.message, true);
    } finally { setBusy(false); }
  });
  $("emailGuardianPreview")?.addEventListener("click", async () => {
    if (state.busy) return;
    setBusy(true);
    try { updateConfigFromControls(); await showPreview(state.config); say("Prévia visual gerada. Nenhum e-mail enviado."); }
    catch (error) { say(error.message, true); }
    finally { setBusy(false); }
  });
  $("emailGuardianSave")?.addEventListener("click", async () => {
    if (state.busy) return;
    setBusy(true);
    try {
      updateConfigFromControls();
      const result = await invoke("layout_save", { config: state.config, prompt: $("emailGuardianPrompt").value.trim() });
      say("Rascunho v" + result.draft.version + " salvo. Ainda não está publicado.");
      await load();
      await showPreview(state.config);
    } catch (error) { say(error.message, true); }
    finally { setBusy(false); }
  });
  $("emailGuardianPublish")?.addEventListener("click", async () => {
    if (state.busy) return;
    setBusy(true);
    try {
      updateConfigFromControls();
      const draft = await invoke("layout_save", { config: state.config, prompt: $("emailGuardianPrompt").value.trim() });
      await invoke("layout_test", { config: state.config, versionId: draft.draft.id });
      const result = await invoke("layout_publish", { versionId: draft.draft.id });
      say("Layout v" + result.layout.version + " publicado após os testes. Nenhum e-mail foi enviado.");
      await load();
      await showPreview(state.config);
    } catch (error) { say(error.message, true); }
    finally { setBusy(false); }
  });
  $("emailGuardianVersions")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-eg-restore]");
    if (!button || state.busy) return;
    setBusy(true);
    try {
      const result = await invoke("layout_rollback", { versionId: button.dataset.egRestore });
      say("Layout v" + result.layout.version + " restaurado. Nenhum e-mail foi enviado.");
      await load();
      await showPreview(state.config);
    } catch (error) { say(error.message, true); }
    finally { setBusy(false); }
  });
  $("emailGuardianColorControls")?.addEventListener("input", updateConfigFromControls);
  ["emailGuardianHeader","emailGuardianKpi","emailGuardianDensity","emailGuardianRadius","emailGuardianFont"]
    .forEach((id) => $(id)?.addEventListener("change", updateConfigFromControls));
  $("emailGuardianRealPreview")?.addEventListener("click", async () => {
    if (state.busy) return;
    setBusy(true);
    try { await loadRealPreview(); say("Prévia real pronta. Nenhum e-mail enviado."); }
    catch (error) { $("emailGuardianRealStatus").textContent = error.message; say(error.message, true); }
    finally { setBusy(false); }
  });

  // The autonomous backend monitor runs every five minutes. The visible dashboard refreshes
  // only operational status; it never overwrites an in-progress layout edit.
  if (panel.offsetParent !== null) load();
  setInterval(() => {
    if (panel.offsetParent !== null && state.health && document.visibilityState === "visible") refreshHealth();
  }, 60000);
})();