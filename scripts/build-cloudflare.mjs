import { copyFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, extname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.cwd();
const OUTPUT = resolve(ROOT, "dist");
const PUBLIC_EXTENSIONS = new Set([
  ".html", ".js", ".mjs", ".css", ".json", ".svg", ".png", ".jpg",
  ".jpeg", ".webp", ".ico", ".woff", ".woff2", ".ttf", ".map"
]);
const ENTRYPOINTS = ["index.html"];

function localReference(raw) {
  if (!raw || /^(?:[a-z]+:|\/\/|#|data:|blob:)/i.test(raw)) return null;
  const clean = decodeURIComponent(String(raw).split(/[?#]/, 1)[0]).trim();
  if (!clean || clean === "/") return null;
  return clean;
}

function referencedFiles(source, filePath, rootDir) {
  const found = new Set();
  const add = (value) => {
    const clean = localReference(value);
    if (!clean) return;
    const candidate = clean.startsWith("/")
      ? resolve(rootDir, "." + clean)
      : resolve(dirname(filePath), clean);
    const rel = relative(rootDir, candidate);
    if (rel.startsWith(".." + sep) || rel === ".." || extname(candidate) === "") return;
    if (PUBLIC_EXTENSIONS.has(extname(candidate).toLowerCase())) found.add(candidate);
  };

  // HTML entrypoints, nested HTML pages, stylesheets, scripts, frames and media.
  for (const match of source.matchAll(/\b(?:src|href|poster|data)\s*=\s*["']([^"']+)["']/gi)) add(match[1]);
  // ES module imports, re-exports and literal dynamic imports.
  for (const match of source.matchAll(/\b(?:import|export)\s*(?:[^"'()]*?\s+from\s*)?\(?\s*["']([^"']+)["']\s*\)?/g)) add(match[1]);
  // CSS @import and url(...).
  for (const match of source.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']/gi)) add(match[1]);
  for (const match of source.matchAll(/url\(\s*["']?([^"'\)]+)["']?\s*\)/gi)) add(match[1]);
  // Local JSON/config resources explicitly requested by browser code.
  for (const match of source.matchAll(/\bfetch\s*\(\s*["']([^"']+)["']/g)) add(match[1]);

  return [...found];
}

export async function collectPublicAssets(root = ROOT) {
  const absoluteRoot = resolve(root);
  const queue = ENTRYPOINTS.map((entry) => resolve(absoluteRoot, entry));
  const visited = new Set();

  while (queue.length) {
    const current = queue.shift();
    if (visited.has(current)) continue;
    const rel = relative(absoluteRoot, current);
    if (rel.startsWith(".." + sep) || rel === "..") {
      throw new Error(`Public asset escapes repository: ${current}`);
    }
    let info;
    try {
      info = await stat(current);
    } catch {
      throw new Error(`Missing public dependency referenced by the app: ${rel}`);
    }
    if (!info.isFile()) throw new Error(`Public dependency is not a file: ${rel}`);
    if (!PUBLIC_EXTENSIONS.has(extname(current).toLowerCase())) {
      throw new Error(`Unsupported public asset type: ${rel}`);
    }
    visited.add(current);

    const source = await readFile(current, "utf8");
    if ([".html", ".js", ".mjs", ".css"].includes(extname(current).toLowerCase())) {
      for (const dependency of referencedFiles(source, current, absoluteRoot)) {
        if (!visited.has(dependency)) queue.push(dependency);
      }
    }
  }

  return [...visited].sort().map((file) => relative(absoluteRoot, file).split(sep).join("/"));
}

async function build() {
  const assets = await collectPublicAssets(ROOT);
  await rm(OUTPUT, { recursive: true, force: true });
  await mkdir(OUTPUT, { recursive: true });
  for (const asset of assets) {
    const destination = resolve(OUTPUT, asset);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(resolve(ROOT, asset), destination);
  }

  const monitoriaRequired = [
    "monitoria-ui.js",
    "monitoria-manual.js",
    "monitoria-selection.js",
    "monitoria-unified-layout.js",
    "monitoria-chat-view.js",
    "monitoria-chat-pdf.js",
    "monitoria-evidence-download.js",
    "monitoria-packages.js",
    "monitoria-official-export.js",
    "ui/ura-recording.js"
  ];
  const missingMonitoria = monitoriaRequired.filter((file) => !assets.includes(file));
  if (missingMonitoria.length) {
    throw new Error("Monitoria bundle incomplete: " + missingMonitoria.join(", "));
  }
  console.log(`Cloudflare assets prepared: ${assets.length} files in dist/.`);
  console.log("Monitoria modules and transitive browser dependencies included.");
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  await build();
}
