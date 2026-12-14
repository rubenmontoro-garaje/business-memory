// memory-hook: manejador del hook de memoria (PreToolUse en Claude Code, preToolUse en Copilot CLI).
//
// Detiene una vez cada escritura en la memoria del asistente y le devuelve la orden de comprobar
// si es una decisión de negocio y si contradice el repositorio. Si el asistente repite la misma
// escritura, la deja pasar. Juzga el asistente; el hook solo garantiza el orden.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { isCopilotFormat, readHookInput } from "./lib/hook-io";
import { readDecisions, shortId } from "./lib/index";
import { clonePath, stateDir } from "./lib/paths";
import { msSinceLastSync, syncRepo } from "./lib/sync";

/** Durante cuánto tiempo se recuerda un contenido detenido. */
const TTL_MS = 15 * 60_000;
/** Si la misma escritura vuelve a llegar antes de esto, es el mismo intento visto por otro hook, no un reintento. */
const SAME_ATTEMPT_MS = 2_000;
/** Si la copia local lleva más que esto sin comprobarse, se intenta actualizar antes de comparar. */
const STALE_MS = 15 * 60_000;

const input = readHookInput();
const copilot = isCopilotFormat(input);

function allow(warning?: string): never {
  if (warning) {
    if (copilot) console.error(`[business-memory] ${warning}`);
    else console.log(JSON.stringify({ systemMessage: `[business-memory] ${warning}` }));
  }
  process.exit(0);
}

function deny(reason: string): never {
  if (copilot) console.log(JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: reason }));
  else console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }));
  process.exit(0);
}

function parseArgs(v: unknown): Record<string, unknown> {
  if (typeof v === "string") {
    try {
      const o = JSON.parse(v);
      return o && typeof o === "object" ? (o as Record<string, unknown>) : { value: v };
    } catch {
      return { value: v };
    }
  }
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

/** Carpetas de memoria automática de Claude Code: <config>/projects/<proyecto>/memory/ */
function isClaudeMemoryPath(file: string): boolean {
  const p = resolve(file.replace(/^~(?=$|[\\/])/, homedir()));
  const custom = process.env.BUSINESS_MEMORY_MEMORY_DIR;
  if (custom && (p + sep).startsWith(resolve(custom) + sep)) return true;
  const roots = [process.env.CLAUDE_CONFIG_DIR, join(homedir(), ".claude")].filter((r): r is string => !!r).map((r) => resolve(r));
  const inConfig = roots.some((r) => p.startsWith(r + sep));
  const parts = p.split(sep);
  const i = parts.lastIndexOf("memory");
  return inConfig && i > 0 && i < parts.length - 1 && parts.includes("projects");
}

const toolName = String(input.tool_name ?? input.toolName ?? "");
const toolArgs = parseArgs(input.tool_input ?? input.toolArgs);

let target = "";
let content = "";

if (/^(Write|Edit|MultiEdit)$/.test(toolName)) {
  const file = String(toolArgs.file_path ?? "");
  if (!file || !isClaudeMemoryPath(file)) allow();
  // MEMORY.md es solo el índice de la memoria: una línea que apunta a cada archivo. No se detiene.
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

// --- ¿Es el segundo intento de un contenido ya detenido? ---
const hash = createHash("sha256").update(`${target}\n${content}`).digest("hex");
const statePath = join(stateDir(), "stopped.json");
let stopped: Record<string, number> = {};
try {
  stopped = JSON.parse(readFileSync(statePath, "utf8")) as Record<string, number>;
} catch {
  /* primera vez */
}
const now = Date.now();
for (const [h, t] of Object.entries(stopped)) if (now - t > TTL_MS) delete stopped[h];

const seen = stopped[hash];
if (seen !== undefined && now - seen > SAME_ATTEMPT_MS) allow();

// --- La copia local tiene que existir y estar razonablemente al día ---
const root = clonePath();
try {
  if (!existsSync(join(root, ".git")) || msSinceLastSync() > STALE_MS) {
    const r = syncRepo({ networkTimeoutMs: 5_000, returnToDefaultBranch: false });
    if (!r.exists) allow(`No hay copia local de las decisiones de negocio y no se ha podido crear (${r.notes.join(" ")}). Esta escritura en memoria no se ha comprobado.`);
    if (r.status === "unverified") allow(`No se ha podido actualizar la copia local de las decisiones de negocio (${r.notes.join(" ")}). Esta escritura en memoria no se ha comprobado.`);
  }
} catch (e) {
  allow(`No se ha podido comprobar la copia local de las decisiones de negocio (${(e as Error).message}). Esta escritura en memoria no se ha comprobado.`);
}

// --- Primer intento: se detiene y se devuelve la orden de comprobar ---
if (seen === undefined) {
  stopped[hash] = now;
  try {
    mkdirSync(stateDir(), { recursive: true });
    writeFileSync(statePath, JSON.stringify(stopped));
  } catch {
    // Si no se puede recordar el intento, detenerlo lo dejaría bloqueado para siempre.
    allow("No se ha podido guardar el estado del hook de memoria. Esta escritura en memoria no se ha comprobado.");
  }
}

let vigentes = "";
try {
  const list = readDecisions(root).decisions.filter((d) => d.estado === "vigente");
  if (!list.length) vigentes = "Ahora mismo no hay ninguna decisión vigente en el repositorio, así que no puede haber contradicción.";
  else {
    const lines = list.map((d) => `- ${d.titulo} (${shortId(d.id)}) · ${d.area || "sin área"} · decisions/${d.file}`);
    const text = lines.join("\n");
    vigentes = text.length <= 3000 ? `Decisiones vigentes:\n${text}` : `Hay ${list.length} decisiones vigentes; están listadas en ${join(root, "INDEX.md")}.`;
  }
} catch {
  vigentes = `El índice está en ${join(root, "INDEX.md")}.`;
}

deny(
  [
    "[business-memory] Escritura en memoria detenida UNA vez para comprobarla. No es un error ni una prohibición.",
    "",
    "Antes de guardar esto en tu memoria:",
    `1. Valora si es una decisión de negocio según la definición de ${join(root, "AGENTS.md")} (algo que fija cómo actúa el negocio a partir de ahora: precios, clientes, producto, prioridades, contrataciones, proveedores, compromisos; no lo son las preferencias personales, el estilo de trabajo ni los datos pasajeros).`,
    "2. Si NO es de negocio: repite exactamente la misma escritura, sin cambiar nada. Pasará.",
    `3. Si ES de negocio: compárala con las decisiones vigentes de ${root} (abre las relevantes).`,
    "   - Si ya está en el repositorio: repite exactamente la misma escritura.",
    "   - Si es nueva y no contradice nada: repite exactamente la misma escritura y, además, propón al usuario registrarla como decisión con la skill business-memory (pull request).",
    "   - Si CONTRADICE una decisión vigente: NO repitas la escritura. Avisa al usuario citando el título y el id corto de esa decisión. Cuál vale se resuelve por pull request: si vale la nueva, propón una decisión que sustituya a la anterior; en ningún caso la guardes en memoria.",
    "",
    vigentes,
    "",
    "Si cambias el contenido, la escritura se detendrá otra vez.",
  ].join("\n"),
);
