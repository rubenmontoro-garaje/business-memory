import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function sh(cwd, ...args) {
  return execFileSync(args[0], args.slice(1), {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid" },
  }).trim();
}

export const TEMPLATE = `---
id:                      # UUID; lo pone el plugin, no se escribe a mano
titulo:
fecha: AAAA-MM-DD
estado: propuesta        # propuesta | vigente | sustituida | descartada
area:                    # precios | producto | ventas | legal | ...
sustituye:               # id de la decisión que reemplaza, si la hay
---

# Título

## Decisión
Una o dos frases.
`;

export function decision({ id, titulo, fecha, estado = "vigente", area = "precios" }) {
  return `---\nid: ${id}\ntitulo: ${titulo}\nfecha: ${fecha}\nestado: ${estado}\narea: ${area}\nsustituye:\n---\n\n# ${titulo}\n\n## Decisión\nTexto.\n`;
}

/**
 * Monta un entorno aislado: un repositorio de decisiones "remoto" (bare) con contenido inicial,
 * una copia de trabajo para simular a otra persona, una copia del plugin que apunta a ese remoto
 * y una carpeta de trabajo vacía para el plugin.
 */
export function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "bm-test-"));
  const remote = join(dir, "remote.git");
  const author = join(dir, "author");
  sh(dir, "git", "init", "-q", "--bare", "-b", "main", remote);
  sh(dir, "git", "clone", "-q", remote, author);
  mkdirSync(join(author, "decisions"), { recursive: true });
  mkdirSync(join(author, "templates"), { recursive: true });
  writeFileSync(join(author, "AGENTS.md"), "# Cómo usar este repositorio\n");
  writeFileSync(join(author, ".gitignore"), "INDEX.md\n");
  writeFileSync(join(author, "templates", "decision.md"), TEMPLATE);
  writeFileSync(join(author, "decisions", "README.md"), "# decisions/\n");
  writeFileSync(join(author, "decisions", "base-price-11111111.md"), decision({ id: "11111111-1111-4111-8111-111111111111", titulo: "Precio base", fecha: "2026-11-02" }));
  sh(author, "git", "checkout", "-q", "-b", "main");
  sh(author, "git", "add", "-A");
  sh(author, "git", "commit", "-q", "-m", "inicial");
  sh(author, "git", "push", "-q", "-u", "origin", "main");

  const plugin = join(dir, "plugin");
  cpSync(join(repoRoot, "scripts"), join(plugin, "scripts"), { recursive: true });
  writeFileSync(join(plugin, "repository"), remote + "\n");

  const home = join(dir, "home");
  const userHome = join(dir, "userhome");
  mkdirSync(userHome, { recursive: true });
  const env = { ...process.env, BUSINESS_MEMORY_HOME: home, HOME: userHome, USERPROFILE: userHome, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  delete env.CLAUDE_CONFIG_DIR;

  const run = (script, args = [], { input, extraEnv } = {}) => {
    const r = spawnSync(process.execPath, [join(plugin, "scripts", `${script}.js`), ...args], { encoding: "utf8", input: input ?? "", env: { ...env, ...extraEnv } });
    return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };

  const push = (file, content, message = "cambio") => {
    writeFileSync(join(author, file), content);
    sh(author, "git", "add", "-A");
    sh(author, "git", "commit", "-q", "-m", message);
    sh(author, "git", "push", "-q", "origin", "main");
  };

  return { dir, remote, author, plugin, home, userHome, clone: join(home, "business-decisions"), run, push, env };
}
