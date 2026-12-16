import { validateReportTemplateManifest } from "./report-template-manifest.ts";

const root = new URL("./templates/v2/", import.meta.url);

Deno.test("versioned V2 source assets match the manifest contract", async () => {
  const manifestText = await Deno.readTextFile(new URL("manifest.json", root));
  const manifest = validateReportTemplateManifest(JSON.parse(manifestText), "v2");
  if (manifest.email.shellPath !== "v2/email/executive-shell.html") {
    throw new Error("unexpected versioned email shell path");
  }
  const shellPath = manifest.email.shellPath.replace(/^v2\//, "");
  const shell = await Deno.readTextFile(new URL(shellPath, root));
  const required = ["{{REPORT_TITLE}}", "{{REPORT_PERIOD}}", "{{REPORT_CONTENT}}", "{{ACTION_PLAN}}"];
  for (const token of required) {
    if (shell.split(token).length !== 2) throw new Error(`shell must contain exactly one ${token}`);
  }
  if (/<script\b|<iframe\b|<object\b|<embed\b|\son[a-z]+\s*=|javascript:/i.test(shell)) {
    throw new Error("versioned shell contains unsafe markup");
  }
  const declared = manifest.assets.find((asset) => asset.path === manifest.email.shellPath);
  if (!declared || declared.contentType !== "text/html") {
    throw new Error("email shell must be declared as text/html in manifest assets");
  }
});
