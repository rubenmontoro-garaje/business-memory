import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Raíz del plugin: los programas empaquetados viven en <raíz>/scripts. */
export function pluginRoot(): string {
  return resolve(__dirname, "..");
}

/** Carpeta de trabajo del plugin en este ordenador. */
export function homeDir(): string {
  return process.env.BUSINESS_MEMORY_HOME || join(homedir(), ".business-memory");
}

/** Ruta fija de la copia local del repositorio de decisiones. */
export function clonePath(): string {
  return join(homeDir(), "business-decisions");
}

export function stateDir(): string {
  return join(homeDir(), "state");
}

/** El puntero: la URL del repositorio de decisiones, en el archivo `repository` del plugin. */
export function repositoryUrl(): string {
  const file = join(pluginRoot(), "repository");
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#"));
  if (!line) throw new Error(`El archivo ${file} no contiene ninguna URL.`);
  return line;
}

export interface Remote {
  host: string;
  /** Ruta sin barras al principio ni `.git` al final: `propietario/repositorio`. */
  path: string;
}

/** Descompone una URL de Git (https o ssh). Devuelve null si no es reconocible, por ejemplo una ruta local. */
export function parseRemote(url: string): Remote | null {
  const clean = (p: string) => p.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/, "");
  const scp = /^(?:[^@/]+@)?([^:/]+):(?!\/\/)(.+)$/.exec(url);
  if (scp && !/^[a-zA-Z]:[\\/]/.test(url)) return { host: scp[1]!.toLowerCase(), path: clean(scp[2]!) };
  try {
    const u = new URL(url);
    if (!u.hostname) return null;
    return { host: u.hostname.toLowerCase(), path: clean(u.pathname) };
  } catch {
    return null;
  }
}

/** Forma comparable de una URL: sin usuario, sin `.git`, sin barra final. */
export function normalizeUrl(url: string): string {
  const r = parseRemote(url);
  if (r) return `${r.host}/${r.path}`.toLowerCase();
  return url.replace(/[\\/]+$/, "").replace(/\.git$/, "");
}
