// Mantiene al día la copia local del repositorio de decisiones.
// Lo usan dos puntos de entrada: `sync` (al usar la skill) y `check-version` (al iniciar sesión).
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { git, gitAvailable } from "./git";
import { buildIndex } from "./index";
import { clonePath, normalizeUrl, repositoryUrl, stateDir } from "./paths";

export type SyncStatus =
  | "created" // no había copia local y se ha creado
  | "updated" // iba por detrás y se ha actualizado
  | "current" // ya estaba al día
  | "untouched" // tiene trabajo local; no se toca
  | "unverified"; // no se ha podido comprobar (sin red, sin permiso, tiempo agotado)

export interface SyncResult {
  path: string;
  url: string;
  exists: boolean;
  status: SyncStatus;
  /** Decisiones (archivos de decisions/) que han cambiado al actualizar. */
  changedDecisions: number;
  repointed: boolean;
  indexBuilt: boolean;
  /** Fecha del último commit de la copia local. */
  lastCommit: string;
  notes: string[];
}

export interface SyncOptions {
  /** Tiempo máximo de cada operación de red. */
  networkTimeoutMs: number;
  /** Si la copia está limpia pero en otra rama, volver a la principal. */
  returnToDefaultBranch: boolean;
}

function ensureExclude(path: string): void {
  // INDEX.md es un archivo generado: que no pueda entrar en ningún commit aunque falte en .gitignore.
  const exclude = join(path, ".git", "info", "exclude");
  try {
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (!/^INDEX\.md$/m.test(current)) {
      mkdirSync(dirname(exclude), { recursive: true });
      appendFileSync(exclude, `${current.endsWith("\n") || !current ? "" : "\n"}INDEX.md\n`);
    }
  } catch {
    /* no es crítico */
  }
}

function lastCommitDate(path: string): string {
  const r = git(["log", "-1", "--format=%cd", "--date=format:%Y-%m-%d %H:%M"], { cwd: path });
  return r.ok ? r.stdout : "";
}

function reason(r: { stderr: string; timedOut: boolean }): string {
  if (r.timedOut) return "tiempo agotado";
  const lines = r.stderr.split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1] ?? "error desconocido";
}

function defaultBranch(path: string, timeoutMs: number): string {
  const local = git(["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"], { cwd: path });
  if (local.ok && local.stdout) return local.stdout.replace(/^origin\//, "");
  const remote = git(["ls-remote", "--symref", "origin", "HEAD"], { cwd: path, timeoutMs });
  const m = /^ref: refs\/heads\/(\S+)\s+HEAD/m.exec(remote.stdout);
  return m ? m[1]! : "";
}

/** Evita que dos procesos (por ejemplo, dos hooks a la vez) toquen la copia al mismo tiempo. */
function withLock<T>(fn: () => T, busy: () => T): T {
  const lock = join(stateDir(), "sync.lock");
  mkdirSync(stateDir(), { recursive: true });
  try {
    if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs < 60_000) return busy();
    writeFileSync(lock, String(process.pid));
  } catch {
    return busy();
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}

export function markSynced(): void {
  try {
    mkdirSync(stateDir(), { recursive: true });
    writeFileSync(join(stateDir(), "last-sync"), new Date().toISOString());
  } catch {
    /* no es crítico */
  }
}

export function msSinceLastSync(): number {
  try {
    return Date.now() - statSync(join(stateDir(), "last-sync")).mtimeMs;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function syncRepo(opts: SyncOptions): SyncResult {
  const path = clonePath();
  const url = repositoryUrl();
  const result: SyncResult = {
    path,
    url,
    exists: existsSync(join(path, ".git")),
    status: "unverified",
    changedDecisions: 0,
    repointed: false,
    indexBuilt: false,
    lastCommit: "",
    notes: [],
  };

  if (!gitAvailable()) {
    result.notes.push("Git no está instalado o no está en el PATH.");
    return result;
  }

  return withLock(
    () => run(result, opts),
    () => {
      result.lastCommit = result.exists ? lastCommitDate(path) : "";
      result.notes.push("Otra comprobación de la copia local está en marcha; no se repite.");
      return result;
    },
  );
}

function run(result: SyncResult, opts: SyncOptions): SyncResult {
  const { path, url } = result;
  const t = opts.networkTimeoutMs;

  // 1. Sin copia local: se crea.
  if (!result.exists) {
    mkdirSync(dirname(path), { recursive: true });
    const clone = git(["clone", "--quiet", url, path], { timeoutMs: Math.max(t, 10_000) });
    if (!clone.ok) {
      rmSync(path, { recursive: true, force: true });
      result.notes.push(`No se ha podido crear la copia local desde ${url}: ${reason(clone)}.`);
      return result;
    }
    result.exists = true;
    result.status = "created";
    ensureExclude(path);
    const built = buildIndex(path);
    result.indexBuilt = true;
    result.changedDecisions = built.decisions.length;
    for (const f of built.skipped) result.notes.push(`decisions/${f} no tiene una cabecera válida y queda fuera del índice.`);
    result.lastCommit = lastCommitDate(path);
    markSynced();
    return result;
  }

  ensureExclude(path);
  result.lastCommit = lastCommitDate(path);

  // 2. Cambio de plataforma: la URL del plugin ya no coincide con la de la copia.
  const origin = git(["remote", "get-url", "origin"], { cwd: path });
  if (!origin.ok) {
    git(["remote", "add", "origin", url], { cwd: path });
    result.repointed = true;
  } else if (normalizeUrl(origin.stdout) !== normalizeUrl(url)) {
    git(["remote", "set-url", "origin", url], { cwd: path });
    result.repointed = true;
    result.notes.push(`El repositorio de decisiones se ha mudado. La copia local apunta ahora a ${url}.`);
  }

  // 3. Traer lo nuevo. No modifica la carpeta de trabajo.
  const fetch = git(["fetch", "--quiet", "--prune", "origin"], { cwd: path, timeoutMs: t });
  if (!fetch.ok) {
    result.status = "unverified";
    result.notes.push(
      `No se ha podido comprobar si hay decisiones nuevas (${reason(fetch)}). La copia local es del ${result.lastCommit || "(sin commits)"}.`,
    );
    ensureIndex(result);
    return result;
  }
  if (result.repointed) git(["remote", "set-head", "origin", "--auto"], { cwd: path, timeoutMs: t });

  const main = defaultBranch(path, t);
  if (!main) {
    // Repositorio remoto vacío: no hay nada que traer.
    result.status = "current";
    ensureIndex(result);
    markSynced();
    return result;
  }

  // 4. Trabajo local: no se toca.
  const dirty = git(["status", "--porcelain"], { cwd: path }).stdout !== "";
  const current = git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd: path }).stdout;
  if (dirty) {
    result.status = "untouched";
    result.notes.push(
      `La copia local (${path}) tiene cambios sin confirmar en la rama \`${current || "(sin rama)"}\`. No se ha actualizado; puede ir por detrás.`,
    );
    ensureIndex(result);
    return result;
  }
  if (current !== main) {
    if (!opts.returnToDefaultBranch) {
      result.status = "untouched";
      result.notes.push(
        `La copia local (${path}) está en la rama \`${current || "(sin rama)"}\`, no en \`${main}\`. No se ha actualizado; puede ir por detrás.`,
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

  // 5. Solo avanza, nunca reescribe.
  const before = git(["rev-parse", "HEAD"], { cwd: path }).stdout;
  const merge = git(["merge", "--quiet", "--ff-only", `origin/${main}`], { cwd: path });
  if (!merge.ok) {
    result.status = "untouched";
    result.notes.push(
      `La rama \`${main}\` de la copia local tiene commits que no están en el repositorio. No se ha actualizado; hay que revisarla a mano.`,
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
  result.changedDecisions = diff.stdout
    .split(/\r?\n/)
    .filter((f) => f.endsWith(".md") && !/readme\.md$/i.test(f)).length;
  rebuildIndex(result);
  return result;
}

function ensureIndex(result: SyncResult): void {
  if (!existsSync(join(result.path, "INDEX.md"))) rebuildIndex(result);
}

function rebuildIndex(result: SyncResult): void {
  try {
    const built = buildIndex(result.path);
    result.indexBuilt = true;
    for (const f of built.skipped) result.notes.push(`decisions/${f} no tiene una cabecera válida y queda fuera del índice.`);
  } catch (e) {
    result.notes.push(`No se ha podido generar INDEX.md: ${(e as Error).message}`);
  }
}
