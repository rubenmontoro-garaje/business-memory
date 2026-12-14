import { spawnSync } from "node:child_process";

export interface GitResult {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export interface GitOptions {
  cwd?: string;
  timeoutMs?: number;
  /** Si es true, Git puede pedir la credencial (igual que un `git push` normal). Por defecto no pregunta nunca. */
  interactive?: boolean;
  input?: string;
}

/** Entorno en el que Git y Git Credential Manager fallan en vez de abrir una ventana o preguntar. */
export function quietEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", LC_ALL: "C" };
}

export function git(args: string[], opts: GitOptions = {}): GitResult {
  const r = spawnSync("git", args, {
    cwd: opts.cwd,
    encoding: "utf8",
    timeout: opts.timeoutMs,
    input: opts.input,
    env: opts.interactive ? { ...process.env, LC_ALL: "C" } : quietEnv(),
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
  return {
    ok: !r.error && r.status === 0,
    code: r.status,
    stdout: (r.stdout ?? "").trim(),
    stderr: r.error && !timedOut ? String(r.error.message) : (r.stderr ?? "").trim(),
    timedOut,
  };
}

export function gitAvailable(): boolean {
  return git(["--version"]).ok;
}

export interface Credential {
  username: string;
  password: string;
}

/**
 * Pide a Git la credencial de un host, por el mismo mecanismo que usa `git push`.
 * Con `cwd` en la copia local se respeta su configuración (por ejemplo, qué cuenta usar).
 */
export function gitCredential(host: string, opts: { cwd?: string; interactive?: boolean; path?: string } = {}): Credential | null {
  const lines = ["protocol=https", `host=${host}`];
  if (opts.path) lines.push(`path=${opts.path}`);
  const r = git(["credential", "fill"], { cwd: opts.cwd, interactive: opts.interactive, input: lines.join("\n") + "\n\n", timeoutMs: opts.interactive ? 180_000 : 15_000 });
  if (!r.ok) return null;
  const fields: Record<string, string> = {};
  for (const line of r.stdout.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 1);
  }
  if (!fields.password) return null;
  return { username: fields.username ?? "", password: fields.password };
}
