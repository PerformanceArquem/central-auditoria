import { copyFile, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const output = resolve(root, "dist");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// The app is self-contained except for this companion script.
await Promise.all([
  copyFile(resolve(root, "index.html"), resolve(output, "index.html")),
  copyFile(resolve(root, "production-flow.js"), resolve(output, "production-flow.js"))
]);

console.log("Cloudflare assets prepared: dist/index.html and dist/production-flow.js");
