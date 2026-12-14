// Generado con `npm run build` a partir de src/. No editar a mano.
"use strict";

// src/new-decision.ts
var import_node_crypto = require("node:crypto");
var import_node_fs2 = require("node:fs");
var import_node_path3 = require("node:path");

// src/lib/git.ts
var import_node_child_process = require("node:child_process");
function quietEnv() {
  return { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", LC_ALL: "C" };
}
function git(args2, opts = {}) {
  const r = (0, import_node_child_process.spawnSync)("git", args2, {
    cwd: opts.cwd,
    encoding: "utf8",
    timeout: opts.timeoutMs,
    input: opts.input,
    env: opts.interactive ? { ...process.env, LC_ALL: "C" } : quietEnv(),
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"]
  });
  const timedOut = r.error?.code === "ETIMEDOUT";
  return {
    ok: !r.error && r.status === 0,
    code: r.status,
    stdout: (r.stdout ?? "").trim(),
    stderr: r.error && !timedOut ? String(r.error.message) : (r.stderr ?? "").trim(),
    timedOut
  };
}

// src/lib/index.ts
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");
function parseFrontMatter(text) {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    const quoted = /^(["'])(.*)\1\s*(?:#.*)?$/.exec(value);
    if (quoted) value = quoted[2];
    else value = value.replace(/(^|\s)#.*$/, "").trim();
    meta[key] = value;
  }
  return meta;
}
function readDecisions(root2) {
  const dir = (0, import_node_path.join)(root2, "decisions");
  const decisions = [];
  const skipped = [];
  if (!(0, import_node_fs.existsSync)(dir)) return { decisions, skipped };
  for (const file2 of (0, import_node_fs.readdirSync)(dir).sort()) {
    if (!file2.endsWith(".md") || file2.toLowerCase() === "readme.md") continue;
    const meta = parseFrontMatter((0, import_node_fs.readFileSync)((0, import_node_path.join)(dir, file2), "utf8"));
    if (!meta || !meta.id || !meta.estado) {
      skipped.push(file2);
      continue;
    }
    decisions.push({
      id: meta.id,
      titulo: meta.titulo || file2,
      fecha: meta.fecha ?? "",
      estado: meta.estado,
      area: meta.area ?? "",
      sustituye: meta.sustituye ?? "",
      file: file2
    });
  }
  decisions.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.file.localeCompare(b.file));
  return { decisions, skipped };
}

// src/lib/paths.ts
var import_node_os = require("node:os");
var import_node_path2 = require("node:path");
function homeDir() {
  return process.env.BUSINESS_MEMORY_HOME || (0, import_node_path2.join)((0, import_node_os.homedir)(), ".business-memory");
}
function clonePath() {
  return (0, import_node_path2.join)(homeDir(), "business-decisions");
}

// src/new-decision.ts
function fail(msg) {
  console.error(`new-decision: ${msg}`);
  process.exit(1);
}
var args = process.argv.slice(2);
var flags = {};
var positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith("--")) {
    const eq = a.indexOf("=");
    if (eq > 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
    else flags[a.slice(2)] = args[++i] ?? "";
  } else positional.push(a);
}
var shortTitle = positional.join(" ").trim();
if (!shortTitle) fail('falta el t\xEDtulo corto en ingl\xE9s. Ejemplo: node new-decision.js "base price"');
var slug = shortTitle.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/, "");
if (!slug) fail("el t\xEDtulo corto no contiene letras ni n\xFAmeros.");
var root = clonePath();
if (!(0, import_node_fs2.existsSync)((0, import_node_path3.join)(root, ".git"))) fail(`no hay copia local en ${root}. Ejecuta antes sync.`);
var templatePath = (0, import_node_path3.join)(root, "templates", "decision.md");
if (!(0, import_node_fs2.existsSync)(templatePath)) fail(`falta la plantilla ${templatePath}.`);
var sustituye = flags.sustituye ?? "";
if (sustituye) {
  const matches = readDecisions(root).decisions.filter((d2) => d2.id.startsWith(sustituye));
  if (matches.length !== 1) fail(`--sustituye ${sustituye}: ${matches.length ? "coincide con varias decisiones" : "no coincide con ninguna decisi\xF3n"}.`);
  sustituye = matches[0].id;
}
if (git(["status", "--porcelain"], { cwd: root }).stdout !== "") {
  fail(`la copia local (${root}) tiene cambios sin confirmar. Termina o descarta ese trabajo antes de crear otra decisi\xF3n.`);
}
var main = git(["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"], { cwd: root }).stdout.replace(/^origin\//, "") || git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd: root }).stdout;
if (!main) fail("no se ha podido averiguar la rama principal.");
var id = (0, import_node_crypto.randomUUID)();
var d = /* @__PURE__ */ new Date();
var fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
var name = `${slug}-${id.slice(0, 8)}`;
var file = `${name}.md`;
var branch = `decision/${name}`;
var base = git(["rev-parse", "--verify", "-q", `origin/${main}`], { cwd: root }).ok ? `origin/${main}` : main;
var sw = git(["switch", "--quiet", "--no-track", "-c", branch, base], { cwd: root });
if (!sw.ok) fail(`no se ha podido crear la rama ${branch}: ${sw.stderr}`);
var values = { id, fecha, estado: "propuesta", titulo: flags.titulo ?? "", area: flags.area ?? "", sustituye };
var template = (0, import_node_fs2.readFileSync)(templatePath, "utf8").replace(/\r\n/g, "\n");
var m = /^---\n([\s\S]*?)\n---\n?/.exec(template);
if (!m || !parseFrontMatter(template)) fail("la plantilla no tiene cabecera.");
var header = m[1].split("\n").map((line) => {
  const i = line.indexOf(":");
  if (i <= 0) return line;
  const key = line.slice(0, i).trim();
  const value = key in values ? values[key] : line.slice(i + 1).replace(/(^|\s)#.*$/, "").trim();
  return value ? `${key}: ${/[:#]/.test(value) ? JSON.stringify(value) : value}` : `${key}:`;
}).join("\n");
var body = template.slice(m[0].length);
if (flags.titulo) body = body.replace(/^# .*$/m, `# ${flags.titulo}`);
(0, import_node_fs2.mkdirSync)((0, import_node_path3.join)(root, "decisions"), { recursive: true });
(0, import_node_fs2.writeFileSync)((0, import_node_path3.join)(root, "decisions", file), `---
${header}
---
${body}`);
console.log(`archivo: decisions/${file}`);
console.log(`ruta: ${(0, import_node_path3.join)(root, "decisions", file)}`);
console.log(`rama: ${branch}`);
console.log(`rama-principal: ${main}`);
console.log(`id: ${id}`);
console.log(`id-corto: ${id.slice(0, 8)}`);
