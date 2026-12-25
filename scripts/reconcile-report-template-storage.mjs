#!/usr/bin/env node
/**
 * Reconcile only the two ARQUEM report-template V2 objects.
 *
 * Default: read-only dry run.
 * Apply: node scripts/reconcile-report-template-storage.mjs --apply
 *
 * Required environment:
 *   SUPABASE_URL=https://yrergpnmxxcuggiassem.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=<server-side key; never commit or share>
 *
 * Existing objects are downloaded to a timestamped local backup before any
 * replacement. No database SQL, function deployment, or feature-flag change.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_URL = "https://yrergpnmxxcuggiassem.supabase.co";
const BUCKET = "report-templates";
const APPLY = process.argv.includes("--apply");
const ALLOWED = [
  {
    object: "v2/manifest.json",
    source: "supabase/functions/audit-email-dispatch/templates/v2/manifest.json",
    contentType: "application/json",
  },
  {
    object: "v2/email/executive-shell.html",
    source: "supabase/functions/audit-email-dispatch/templates/v2/email/executive-shell.html",
    contentType: "text/html",
  },
];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
function storageUrl(object) {
  return PROJECT_URL + "/storage/v1/object/" + BUCKET + "/" +
    object.split("/").map(encodeURIComponent).join("/");
}
async function request(url, key, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(init.headers || {}),
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Storage HTTP ${response.status}: ${body.slice(0, 500)}`);
  }
  return response;
}

const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error("Defina SUPABASE_SERVICE_ROLE_KEY no ambiente; não coloque a chave em arquivos.");
if (process.env.SUPABASE_URL && process.env.SUPABASE_URL.replace(/\/$/, "") !== PROJECT_URL) {
  throw new Error("SUPABASE_URL não corresponde ao projeto autorizado; operação cancelada.");
}
const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupRoot = APPLY ? resolve(ROOT, "storage-backups", timestamp) : null;
const summary = [];

for (const item of ALLOWED) {
  const sourceBytes = await (await import("node:fs/promises")).readFile(resolve(ROOT, item.source));
  if (sourceBytes.length > 524288) throw new Error(`Arquivo acima do limite permitido: ${item.source}`);
  if (item.object.endsWith(".json")) JSON.parse(sourceBytes.toString("utf8"));
  const currentResponse = await fetch(storageUrl(item.object), {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  let currentBytes = null;
  if (currentResponse.ok) currentBytes = Buffer.from(await currentResponse.arrayBuffer());
  else if (currentResponse.status !== 404) {
    const body = await currentResponse.text().catch(() => "");
    throw new Error(`Falha ao ler ${item.object}: HTTP ${currentResponse.status} ${body.slice(0, 300)}`);
  }

  const sourceHash = sha256(sourceBytes);
  const currentHash = currentBytes ? sha256(currentBytes) : null;
  const same = currentHash === sourceHash;
  summary.push({ object: item.object, exists: !!currentBytes, currentSha256: currentHash, sourceSha256: sourceHash, identical: same });

  if (!same && currentBytes && APPLY) {
    const backupPath = resolve(backupRoot, item.object);
    await mkdir(dirname(backupPath), { recursive: true });
    await writeFile(backupPath, currentBytes, { flag: "wx" });
  }
  if (!same && APPLY) {
    await request(storageUrl(item.object), key, {
      method: "POST",
      headers: {
        "Content-Type": item.contentType,
        "x-upsert": "true",
        "cache-control": "3600",
      },
      body: sourceBytes,
    });
    const verify = await request(storageUrl(item.object), key);
    const verifiedBytes = Buffer.from(await verify.arrayBuffer());
    if (sha256(verifiedBytes) !== sourceHash) {
      throw new Error(`Verificação pós-upload falhou para ${item.object}`);
    }
    summary[summary.length - 1].uploadedAndVerified = true;
  }
}

console.log(JSON.stringify({
  project: "yrergpnmxxcuggiassem",
  bucket: BUCKET,
  mode: APPLY ? "APPLY" : "DRY_RUN",
  backupDirectory: backupRoot,
  files: summary,
  note: APPLY
    ? "Somente os dois objetos permitidos foram sincronizados e relidos."
    : "Nenhuma alteração foi feita. Revise o resumo e execute novamente com --apply para sincronizar.",
}, null, 2));
