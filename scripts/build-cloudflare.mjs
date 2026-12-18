import { copyFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, extname, relative, resolve, sep } from "node:path";

const root = process.cwd();
const output = resolve(root, "dist");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

const copied = new Set();
const textExtensions = new Set([".html", ".js", ".mjs", ".cjs", ".css", ".json", ".svg", ".xml"]);
const ignoredPrefixes = ["/api/", "/functions/"];

function cleanReference(value) {
  return String(value || "").trim().replace(/[?#].*$/, "");
}

function localCandidate(reference, fromFile) {
  const value = cleanReference(reference);
  if (!value || /^(?:https?:|data:|blob:|mailto:|tel:|javascript:|\/\/|#)/i.test(value)) return null;
  if (ignoredPrefixes.some(prefix => value.startsWith(prefix))) return null;
  if (value.startsWith("/")) return resolve(root, value.slice(1));
  if (value.startsWith("./") || value.startsWith("../")) return resolve(dirname(fromFile), value);
  return null;
}

async function resolveExisting(candidate) {
  if (!candidate) return null;
  const choices = [candidate, candidate + ".js", candidate + ".mjs", candidate + ".cjs", resolve(candidate, "index.js")];
  for (const path of choices) {
    try { if ((await stat(path)).isFile()) return path; } catch { /* try next extension */ }
  }
  return null;
}


function checkJavaScript(source, label) {
  const result = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: source, encoding: "utf8", maxBuffer: 8 * 1024 * 1024
  });
  if (result.status !== 0) {
    throw new Error("JavaScript syntax check failed for " + label + ":\n" + (result.stderr || result.stdout || "Unknown syntax error"));
  }
}

function checkInlineScripts(html) {
  let index = 0;
  for (const match of html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)) {
    const attributes = match[1] || "";
    if (/\\bsrc\\s*=/i.test(attributes)) continue;
    const type = /\\btype=["']([^"']+)["']/i.exec(attributes)?.[1]?.toLowerCase();
    if (type && !["text/javascript", "application/javascript", "module"].includes(type)) continue;
    const source = (match[2] || "").trim();
    if (source) checkJavaScript(source, "index.html inline script " + (++index));
  }
}

function htmlReferences(source) {
  const refs = [];
  const tags = source.match(/<(?:script|link|img|source|video|audio|iframe|object|embed)[^>]*>/gi) || [];
  for (const tag of tags) {
    for (const match of tag.matchAll(/(?:src|href|poster|data)=["']([^"']+)["']/gi)) refs.push(match[1]);
    for (const match of tag.matchAll(/srcset=["']([^"']+)["']/gi)) {
      for (const item of match[1].split(",")) refs.push(item.trim().split(/\s+/)[0]);
    }
  }
  return refs;
}

function moduleReferences(source) {
  const refs = [];
  const patterns = [
    /\b(?:from|import)\s*["']([^"']+)["']/g,
    /\bimport\(\s*["']([^"']+)["']\s*\)/g,
    /\bnew\s+URL\(\s*["']([^"']+)["']/g
  ];
  for (const pattern of patterns) for (const match of source.matchAll(pattern)) refs.push(match[1]);
  return refs;
}

function cssReferences(source) {
  const refs = [];
  for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) refs.push(match[1]);
  for (const match of source.matchAll(/@import\s+["']([^"']+)["']/gi)) refs.push(match[1]);
  return refs;
}

async function copyAsset(sourcePath) {
  if (copied.has(sourcePath)) return;
  const relativePath = relative(root, sourcePath);
  if (!relativePath || relativePath.startsWith(".." + sep)) throw new Error("Asset outside project root: " + sourcePath);
  const info = await stat(sourcePath);
  if (!info.isFile()) throw new Error("Referenced asset is not a file: " + relativePath);
  copied.add(sourcePath);

  const destination = resolve(output, relativePath);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(sourcePath, destination);

  const extension = extname(sourcePath).toLowerCase();
  if (!textExtensions.has(extension)) return;
  const source = await readFile(sourcePath, "utf8");
  if ([".js", ".mjs", ".cjs"].includes(extension)) checkJavaScript(source, relativePath);
  if (extension === ".html") checkInlineScripts(source);
  let references = [];
  if (extension === ".html") references = htmlReferences(source);
  else if (extension === ".css") references = cssReferences(source);
  else if ([".js", ".mjs", ".cjs"].includes(extension)) references = moduleReferences(source);

  for (const reference of references) {
    const candidate = localCandidate(reference, sourcePath);
    if (!candidate) continue;
    const dependency = await resolveExisting(candidate);
    if (!dependency) {
      if (/\.(?:js|mjs|cjs|css|svg|png|jpe?g|webp|woff2?|ttf|json)(?:[?#]|$)/i.test(reference)) {
        throw new Error("Referenced local asset not found: " + reference + " from " + relativePath);
      }
      continue;
    }
    await copyAsset(dependency);
  }
}

await copyAsset(resolve(root, "index.html"));
console.log("Cloudflare assets prepared (" + copied.size + " files):");
for (const file of [...copied].sort()) console.log(" - " + relative(root, file));
