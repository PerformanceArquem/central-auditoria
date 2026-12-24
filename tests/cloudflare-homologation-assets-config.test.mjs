import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const config = JSON.parse(
  await readFile(new URL("../wrangler.homologation.jsonc", import.meta.url), "utf8")
);

test("homologation Worker has a real static-assets binding", () => {
  assert.equal(config.name, "central-auditoria-homologacao");
  assert.equal(config.main, "./cloudflare/worker.baseline.mjs");
  assert.deepEqual(config.assets, {
    directory: "./dist",
    binding: "ASSETS",
    run_worker_first: ["/", "/index.html", "/api/*", "/monitoria-selection.js"]
  });
});

test("homologation config preserves the existing public bindings", () => {
  assert.equal(config.vars.SUPABASE_URL, "https://dvaaicqajlppuigeyejr.supabase.co");
  assert.ok(config.vars.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(config.vars.ZENVIA_URA_DID_NUMBERS, "4130135878");
  assert.equal(config.vars.ZENVIA_URA_SCOPE_CONFIRMED, "true");
});

test("homologation config requires existing secrets without embedding values", () => {
  assert.deepEqual(config.secrets.required, [
    "MOVIDESK_TOKEN",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ZENVIA_ACCESS_TOKEN",
    "ZENVIA_SUPPORT_EXTENSION_IDS",
    "ZENVIA_SUPPORT_EXTENSION_NUMBERS",
    "ZENVIA_VOICE_QUEUE_ID"
  ]);
  assert.ok(config.secrets.required.every((name) => !(name in config.vars)));
});
