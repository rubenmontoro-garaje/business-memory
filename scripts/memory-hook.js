// Generado con `npm run build` a partir de src/. No editar a mano.
"use strict";

// src/memory-hook.ts
var import_node_crypto = require("node:crypto");
var import_node_fs5 = require("node:fs");
var import_node_os2 = require("node:os");
var import_node_path4 = require("node:path");

// src/lib/hook-io.ts
var import_node_fs = require("node:fs");
function readHookInput() {
  if (process.stdin.isTTY) return {};
  try {
    const text = (0, import_node_fs.readFileSync)(0, "utf8").trim();
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}
function isCopilotFormat(input2) {
  if ("hook_event_name" in input2 || "tool_name" in input2 || "session_id" in input2) return false;
  return "toolName" in input2 || "sessionId" in input2 || "timestamp" in input2;
}

// src/lib/index.ts
var import_node_fs2 = require("node:fs");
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
  if (!(0, import_node_fs2.existsSync)(dir)) return { decisions, skipped };
  for (const file of (0, import_node_fs2.readdirSync)(dir).sort()) {
    if (!file.endsWith(".md") || file.toLowerCase() === "readme.md") continue;
    const meta = parseFrontMatter((0, import_node_fs2.readFileSync)((0, import_node_path.join)(dir, file), "utf8"));
    if (!meta || !meta.id || !meta.estado) {
      skipped.push(file);
      continue;
    }
    decisions.push({
      id: meta.id,
      titulo: meta.titulo || file,
      fecha: meta.fecha ?? "",
      estado: meta.estado,
      area: meta.area ?? "",
      sustituye: meta.sustituye ?? "",
      file
    });
  }
  decisions.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.file.localeCompare(b.file));
  return { decisions, skipped };
}
var shortId = (id) => id.slice(0, 8);
var cell = (s) => s.replace(/\|/g, "\\|");
function buildIndex(root2) {
  const { decisions, skipped } = readDecisions(root2);
  const rows = decisions.map(
    (d) => `| ${shortId(d.id)} | [${cell(d.titulo)}](decisions/${d.file}) | ${cell(d.area)} | ${cell(d.estado)} | ${d.fecha} |`
  );
  const indexPath = (0, import_node_path.join)(root2, "INDEX.md");
  (0, import_node_fs2.writeFileSync)(
    indexPath,
    [
      "# \xCDndice de decisiones",
      "",
      "<!-- Generado por el plugin. No editar a mano. -->",
      "",
      decisions.length ? "" : "Todav\xEDa no hay ninguna decisi\xF3n registrada.\n",
      "| ID | Decisi\xF3n | \xC1rea | Estado | Fecha |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
      ""
    ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n")
  );
  return { decisions, skipped, indexPath };
}

// src/lib/paths.ts
var import_node_fs3 = require("node:fs");
var import_node_os = require("node:os");
var import_node_path2 = require("node:path");
function pluginRoot() {
  return (0, import_node_path2.resolve)(__dirname, "..");
}
function homeDir() {
  return process.env.BUSINESS_MEMORY_HOME || (0, import_node_path2.join)((0, import_node_os.homedir)(), ".business-memory");
}
function clonePath() {
  return (0, import_node_path2.join)(homeDir(), "business-decisions");
}
function stateDir() {
  return (0, import_node_path2.join)(homeDir(), "state");
}
function repositoryUrl() {
  const file = (0, import_node_path2.join)(pluginRoot(), "repository");
  const line = (0, import_node_fs3.readFileSync)(file, "utf8").split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#"));
  if (!line) throw new Error(`El archivo ${file} no contiene ninguna URL.`);
  return line;
}
function parseRemote(url) {
  const clean = (p) => p.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/, "");
  const scp = /^(?:[^@/]+@)?([^:/]+):(?!\/\/)(.+)$/.exec(url);
  if (scp && !/^[a-zA-Z]:[\\/]/.test(url)) return { host: scp[1].toLowerCase(), path: clean(scp[2]) };
  try {
    const u = new URL(url);
    if (!u.hostname) return null;
    return { host: u.hostname.toLowerCase(), path: clean(u.pathname) };
  } catch {
    return null;
  }
}
function normalizeUrl(url) {
  const r = parseRemote(url);
  if (r) return `${r.host}/${r.path}`.toLowerCase();
  return url.replace(/[\\/]+$/, "").replace(/\.git$/, "");
}

// src/lib/sync.ts
var import_node_fs4 = require("node:fs");
var import_node_path3 = require("node:path");

// src/lib/git.ts
var import_node_child_process = require("node:child_process");
function quietEnv() {
  return { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", LC_ALL: "C" };
}
function git(args, opts = {}) {
  const r = (0, import_node_child_process.spawnSync)("git", args, {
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
function gitAvailable() {
  return git(["--version"]).ok;
}

// src/lib/sync.ts
function ensureExclude(path) {
  const exclude = (0, import_node_path3.join)(path, ".git", "info", "exclude");
  try {
    const current = (0, import_node_fs4.existsSync)(exclude) ? (0, import_node_fs4.readFileSync)(exclude, "utf8") : "";
    if (!/^INDEX\.md$/m.test(current)) {
      (0, import_node_fs4.mkdirSync)((0, import_node_path3.dirname)(exclude), { recursive: true });
      (0, import_node_fs4.appendFileSync)(exclude, `${current.endsWith("\n") || !current ? "" : "\n"}INDEX.md
`);
    }
  } catch {
  }
}
function lastCommitDate(path) {
  const r = git(["log", "-1", "--format=%cd", "--date=format:%Y-%m-%d %H:%M"], { cwd: path });
  return r.ok ? r.stdout : "";
}
function reason(r) {
  if (r.timedOut) return "tiempo agotado";
  const lines = r.stderr.split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1] ?? "error desconocido";
}
function defaultBranch(path, timeoutMs) {
  const local = git(["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"], { cwd: path });
  if (local.ok && local.stdout) return local.stdout.replace(/^origin\//, "");
  const remote = git(["ls-remote", "--symref", "origin", "HEAD"], { cwd: path, timeoutMs });
  const m = /^ref: refs\/heads\/(\S+)\s+HEAD/m.exec(remote.stdout);
  return m ? m[1] : "";
}
function withLock(fn, busy) {
  const lock = (0, import_node_path3.join)(stateDir(), "sync.lock");
  (0, import_node_fs4.mkdirSync)(stateDir(), { recursive: true });
  try {
    if ((0, import_node_fs4.existsSync)(lock) && Date.now() - (0, import_node_fs4.statSync)(lock).mtimeMs < 6e4) return busy();
    (0, import_node_fs4.writeFileSync)(lock, String(process.pid));
  } catch {
    return busy();
  }
  try {
    return fn();
  } finally {
    (0, import_node_fs4.rmSync)(lock, { force: true });
  }
}
function markSynced() {
  try {
    (0, import_node_fs4.mkdirSync)(stateDir(), { recursive: true });
    (0, import_node_fs4.writeFileSync)((0, import_node_path3.join)(stateDir(), "last-sync"), (/* @__PURE__ */ new Date()).toISOString());
  } catch {
  }
}
function msSinceLastSync() {
  try {
    return Date.now() - (0, import_node_fs4.statSync)((0, import_node_path3.join)(stateDir(), "last-sync")).mtimeMs;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}
function syncRepo(opts) {
  const path = clonePath();
  const url = repositoryUrl();
  const result = {
    path,
    url,
    exists: (0, import_node_fs4.existsSync)((0, import_node_path3.join)(path, ".git")),
    status: "unverified",
    changedDecisions: 0,
    repointed: false,
    indexBuilt: false,
    lastCommit: "",
    notes: []
  };
  if (!gitAvailable()) {
    result.notes.push("Git no est\xE1 instalado o no est\xE1 en el PATH.");
    return result;
  }
  return withLock(
    () => run(result, opts),
    () => {
      result.lastCommit = result.exists ? lastCommitDate(path) : "";
      result.notes.push("Otra comprobaci\xF3n de la copia local est\xE1 en marcha; no se repite.");
      return result;
    }
  );
}
function run(result, opts) {
  const { path, url } = result;
  const t = opts.networkTimeoutMs;
  if (!result.exists) {
    (0, import_node_fs4.mkdirSync)((0, import_node_path3.dirname)(path), { recursive: true });
    const clone = git(["clone", "--quiet", url, path], { timeoutMs: Math.max(t, 1e4) });
    if (!clone.ok) {
      (0, import_node_fs4.rmSync)(path, { recursive: true, force: true });
      result.notes.push(`No se ha podido crear la copia local desde ${url}: ${reason(clone)}.`);
      return result;
    }
    result.exists = true;
    result.status = "created";
    ensureExclude(path);
    const built = buildIndex(path);
    result.indexBuilt = true;
    result.changedDecisions = built.decisions.length;
    for (const f of built.skipped) result.notes.push(`decisions/${f} no tiene una cabecera v\xE1lida y queda fuera del \xEDndice.`);
    result.lastCommit = lastCommitDate(path);
    markSynced();
    return result;
  }
  ensureExclude(path);
  result.lastCommit = lastCommitDate(path);
  const origin = git(["remote", "get-url", "origin"], { cwd: path });
  if (!origin.ok) {
    git(["remote", "add", "origin", url], { cwd: path });
    result.repointed = true;
  } else if (normalizeUrl(origin.stdout) !== normalizeUrl(url)) {
    git(["remote", "set-url", "origin", url], { cwd: path });
    result.repointed = true;
    result.notes.push(`El repositorio de decisiones se ha mudado. La copia local apunta ahora a ${url}.`);
  }
  const fetch = git(["fetch", "--quiet", "--prune", "origin"], { cwd: path, timeoutMs: t });
  if (!fetch.ok) {
    result.status = "unverified";
    result.notes.push(
      `No se ha podido comprobar si hay decisiones nuevas (${reason(fetch)}). La copia local es del ${result.lastCommit || "(sin commits)"}.`
    );
    ensureIndex(result);
    return result;
  }
  if (result.repointed) git(["remote", "set-head", "origin", "--auto"], { cwd: path, timeoutMs: t });
  const main = defaultBranch(path, t);
  if (!main) {
    result.status = "current";
    ensureIndex(result);
    markSynced();
    return result;
  }
  const dirty = git(["status", "--porcelain"], { cwd: path }).stdout !== "";
  const current = git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd: path }).stdout;
  if (dirty) {
    result.status = "untouched";
    result.notes.push(
      `La copia local (${path}) tiene cambios sin confirmar en la rama \`${current || "(sin rama)"}\`. No se ha actualizado; puede ir por detr\xE1s.`
    );
    ensureIndex(result);
    return result;
  }
  if (current !== main) {
    if (!opts.returnToDefaultBranch) {
      result.status = "untouched";
      result.notes.push(
        `La copia local (${path}) est\xE1 en la rama \`${current || "(sin rama)"}\`, no en \`${main}\`. No se ha actualizado; puede ir por detr\xE1s.`
      );
      ensureIndex(result);
      return result;
    }
    const sw = git(["switch", "--quiet", main], { cwd: path });
    if (!sw.ok) {
      result.status = "untouched";
      result.notes.push(`No se ha podido volver a la rama \`${main}\`: ${reason(sw)}.`);
      ensureIndex(result);
      return result;
    }
  }
  const before = git(["rev-parse", "HEAD"], { cwd: path }).stdout;
  const merge = git(["merge", "--quiet", "--ff-only", `origin/${main}`], { cwd: path });
  if (!merge.ok) {
    result.status = "untouched";
    result.notes.push(
      `La rama \`${main}\` de la copia local tiene commits que no est\xE1n en el repositorio. No se ha actualizado; hay que revisarla a mano.`
    );
    ensureIndex(result);
    return result;
  }
  const after = git(["rev-parse", "HEAD"], { cwd: path }).stdout;
  markSynced();
  if (before === after) {
    result.status = "current";
    ensureIndex(result);
    return result;
  }
  result.status = "updated";
  result.lastCommit = lastCommitDate(path);
  const diff = git(["diff", "--name-only", before, after, "--", "decisions"], { cwd: path });
  result.changedDecisions = diff.stdout.split(/\r?\n/).filter((f) => f.endsWith(".md") && !/readme\.md$/i.test(f)).length;
  rebuildIndex(result);
  return result;
}
function ensureIndex(result) {
  if (!(0, import_node_fs4.existsSync)((0, import_node_path3.join)(result.path, "INDEX.md"))) rebuildIndex(result);
}
function rebuildIndex(result) {
  try {
    const built = buildIndex(result.path);
    result.indexBuilt = true;
    for (const f of built.skipped) result.notes.push(`decisions/${f} no tiene una cabecera v\xE1lida y queda fuera del \xEDndice.`);
  } catch (e) {
    result.notes.push(`No se ha podido generar INDEX.md: ${e.message}`);
  }
}

// src/memory-hook.ts
var TTL_MS = 15 * 6e4;
var SAME_ATTEMPT_MS = 2e3;
var STALE_MS = 15 * 6e4;
var input = readHookInput();
var copilot = isCopilotFormat(input);
function allow(warning) {
  if (warning) {
    if (copilot) console.error(`[business-memory] ${warning}`);
    else console.log(JSON.stringify({ systemMessage: `[business-memory] ${warning}` }));
  }
  process.exit(0);
}
function deny(reason2) {
  if (copilot) console.log(JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: reason2 }));
  else console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason2 } }));
  process.exit(0);
}
function parseArgs(v) {
  if (typeof v === "string") {
    try {
      const o = JSON.parse(v);
      return o && typeof o === "object" ? o : { value: v };
    } catch {
      return { value: v };
    }
  }
  return v && typeof v === "object" ? v : {};
}
function isClaudeMemoryPath(file) {
  const p = (0, import_node_path4.resolve)(file.replace(/^~(?=$|[\\/])/, (0, import_node_os2.homedir)()));
  const custom = process.env.BUSINESS_MEMORY_MEMORY_DIR;
  if (custom && (p + import_node_path4.sep).startsWith((0, import_node_path4.resolve)(custom) + import_node_path4.sep)) return true;
  const roots = [process.env.CLAUDE_CONFIG_DIR, (0, import_node_path4.join)((0, import_node_os2.homedir)(), ".claude")].filter((r) => !!r).map((r) => (0, import_node_path4.resolve)(r));
  const inConfig = roots.some((r) => p.startsWith(r + import_node_path4.sep));
  const parts = p.split(import_node_path4.sep);
  const i = parts.lastIndexOf("memory");
  return inConfig && i > 0 && i < parts.length - 1 && parts.includes("projects");
}
var toolName = String(input.tool_name ?? input.toolName ?? "");
var toolArgs = parseArgs(input.tool_input ?? input.toolArgs);
var target = "";
var content = "";
if (/^(Write|Edit|MultiEdit)$/.test(toolName)) {
  const file = String(toolArgs.file_path ?? "");
  if (!file || !isClaudeMemoryPath(file)) allow();
  if (/(^|[\\/])MEMORY\.md$/.test(file)) allow();
  target = file;
  content = String(toolArgs.content ?? toolArgs.new_string ?? JSON.stringify(toolArgs.edits ?? ""));
} else if (/^(store_memory|memory_store|save_memory|create_memory|update_memory)$/i.test(toolName) || /^memory$/i.test(toolName)) {
  target = toolName;
  content = JSON.stringify(toolArgs);
} else {
  allow();
}
if (!content.trim()) allow();
var hash = (0, import_node_crypto.createHash)("sha256").update(`${target}
${content}`).digest("hex");
var statePath = (0, import_node_path4.join)(stateDir(), "stopped.json");
var stopped = {};
try {
  stopped = JSON.parse((0, import_node_fs5.readFileSync)(statePath, "utf8"));
} catch {
}
var now = Date.now();
for (const [h, t] of Object.entries(stopped)) if (now - t > TTL_MS) delete stopped[h];
var seen = stopped[hash];
if (seen !== void 0 && now - seen > SAME_ATTEMPT_MS) allow();
var root = clonePath();
try {
  if (!(0, import_node_fs5.existsSync)((0, import_node_path4.join)(root, ".git")) || msSinceLastSync() > STALE_MS) {
    const r = syncRepo({ networkTimeoutMs: 5e3, returnToDefaultBranch: false });
    if (!r.exists) allow(`No hay copia local de las decisiones de negocio y no se ha podido crear (${r.notes.join(" ")}). Esta escritura en memoria no se ha comprobado.`);
    if (r.status === "unverified") allow(`No se ha podido actualizar la copia local de las decisiones de negocio (${r.notes.join(" ")}). Esta escritura en memoria no se ha comprobado.`);
  }
} catch (e) {
  allow(`No se ha podido comprobar la copia local de las decisiones de negocio (${e.message}). Esta escritura en memoria no se ha comprobado.`);
}
if (seen === void 0) {
  stopped[hash] = now;
  try {
    (0, import_node_fs5.mkdirSync)(stateDir(), { recursive: true });
    (0, import_node_fs5.writeFileSync)(statePath, JSON.stringify(stopped));
  } catch {
    allow("No se ha podido guardar el estado del hook de memoria. Esta escritura en memoria no se ha comprobado.");
  }
}
var vigentes = "";
try {
  const list = readDecisions(root).decisions.filter((d) => d.estado === "vigente");
  if (!list.length) vigentes = "Ahora mismo no hay ninguna decisi\xF3n vigente en el repositorio, as\xED que no puede haber contradicci\xF3n.";
  else {
    const lines = list.map((d) => `- ${d.titulo} (${shortId(d.id)}) \xB7 ${d.area || "sin \xE1rea"} \xB7 decisions/${d.file}`);
    const text = lines.join("\n");
    vigentes = text.length <= 3e3 ? `Decisiones vigentes:
${text}` : `Hay ${list.length} decisiones vigentes; est\xE1n listadas en ${(0, import_node_path4.join)(root, "INDEX.md")}.`;
  }
} catch {
  vigentes = `El \xEDndice est\xE1 en ${(0, import_node_path4.join)(root, "INDEX.md")}.`;
}
deny(
  [
    "[business-memory] Escritura en memoria detenida UNA vez para comprobarla. No es un error ni una prohibici\xF3n.",
    "",
    "Antes de guardar esto en tu memoria:",
    `1. Valora si es una decisi\xF3n de negocio seg\xFAn la definici\xF3n de ${(0, import_node_path4.join)(root, "AGENTS.md")} (algo que fija c\xF3mo act\xFAa el negocio a partir de ahora: precios, clientes, producto, prioridades, contrataciones, proveedores, compromisos; no lo son las preferencias personales, el estilo de trabajo ni los datos pasajeros).`,
    "2. Si NO es de negocio: repite exactamente la misma escritura, sin cambiar nada. Pasar\xE1.",
    `3. Si ES de negocio: comp\xE1rala con las decisiones vigentes de ${root} (abre las relevantes).`,
    "   - Si ya est\xE1 en el repositorio: repite exactamente la misma escritura.",
    "   - Si es nueva y no contradice nada: repite exactamente la misma escritura y, adem\xE1s, prop\xF3n al usuario registrarla como decisi\xF3n con la skill business-memory (pull request).",
    "   - Si CONTRADICE una decisi\xF3n vigente: NO repitas la escritura. Avisa al usuario citando el t\xEDtulo y el id corto de esa decisi\xF3n. Cu\xE1l vale se resuelve por pull request: si vale la nueva, prop\xF3n una decisi\xF3n que sustituya a la anterior; en ning\xFAn caso la guardes en memoria.",
    "",
    vigentes,
    "",
    "Si cambias el contenido, la escritura se detendr\xE1 otra vez."
  ].join("\n")
);
