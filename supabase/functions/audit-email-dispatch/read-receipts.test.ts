import { appendReceiptHtml, hashReceiptToken, prepareReadReceipt, receiptToken } from "../_shared/read-receipts.ts";

Deno.test("delivery metadata does not add an open-tracking pixel or text", async () => {
  const secret = "test-secret-only";
  const dispatchKey = "dry-run-dispatch-001";
  const email = "homologacao@arquem.com.br";
  const token = await receiptToken(secret, dispatchKey);
  const expectedHash = await hashReceiptToken(token);
  let submitted: Record<string, unknown> | null = null;
  const db = async (_path: string, init?: RequestInit) => {
    submitted = JSON.parse(String(init?.body || "{}"));
    return [{
      token_hash: expectedHash,
      recipient_email: email,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    }];
  };
  const result = await prepareReadReceipt(db, secret, { dispatchKey, source: "sector" }, email, "Teste");
  if (result.text !== "" || result.html !== "") throw new Error("Email must not include read/open tracking");
  if (submitted && Object.hasOwn(submitted, "open_token_hash")) throw new Error("Open token must not be stored");
  if (appendReceiptHtml("<html><body>Relatório</body></html>", result.html) !== "<html><body>Relatório</body></html>")
    throw new Error("Empty tracking section must leave email HTML unchanged");
});

Deno.test("receipt token remains deterministic for the same dispatch key", async () => {
  const first = await receiptToken("test-secret-only", "dispatch-002");
  const second = await receiptToken("test-secret-only", "dispatch-002");
  if (first !== second) throw new Error("Receipt token changed for the same dispatch key");
});
