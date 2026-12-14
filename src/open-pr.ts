// open-pr: abre el pull request con la herramienta del proveedor, elegida por el host del remoto.
//   github.com    → gh, con la credencial que Git ya tiene
//   bitbucket.org → bb
//   otro host     → no abre nada: la rama subida es la propuesta
// Se usa igual en todos los casos:
//   node open-pr.js pr create --head <rama> --title <título> --body-file <archivo>
// Trabaja siempre sobre la copia local del repositorio de decisiones.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { bbMain } from "./lib/bb-cli";
import { git, gitCredential } from "./lib/git";
import { clonePath, parseRemote } from "./lib/paths";

const argv = process.argv.slice(2);
const cwd = clonePath();

function flag(name: string): string {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0) return argv[i + 1] ?? "";
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : "";
}

async function main(): Promise<number> {
  if (!existsSync(join(cwd, ".git"))) {
    console.error(`open-pr: no hay copia local en ${cwd}. Ejecuta antes sync.`);
    return 1;
  }
  const origin = git(["remote", "get-url", "origin"], { cwd }).stdout;
  const remote = parseRemote(origin);
  const host = remote?.host ?? "";
  const head = flag("head") || git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd }).stdout;
  const creating = argv[0] === "pr" && argv[1] === "create";

  if (argv[0] === "pr" && argv[1] === "merge") {
    console.error("open-pr: el asistente no fusiona pull requests. La fusión la hace quien aprueba.");
    return 1;
  }

  if (host === "bitbucket.org") return bbMain(argv, cwd);

  if (host === "github.com" && remote) {
    const manual = `https://github.com/${remote.path}/compare/${encodeURIComponent(head).replace(/%2F/g, "/")}?expand=1`;
    // Se usa la identidad de Git: gh recibe la credencial que Git ya tiene para github.com.
    // Solo si no la hay se recurre al inicio de sesión propio de gh.
    const cred = gitCredential("github.com", { cwd, interactive: false });
    const env = { ...process.env };
    if (cred) {
      env.GH_TOKEN = cred.password;
      delete env.GITHUB_TOKEN;
    }
    env.GH_PROMPT_DISABLED = "1";
    const r = spawnSync("gh", argv, { cwd, env, encoding: "utf8", windowsHide: true });
    if (r.error) {
      const missing = (r.error as NodeJS.ErrnoException).code === "ENOENT";
      console.error(missing ? "open-pr: gh (GitHub CLI) no está instalado. Instálalo desde https://cli.github.com." : `open-pr: no se ha podido ejecutar gh: ${r.error.message}`);
      if (creating) console.error(`Para abrir el pull request a mano: ${manual}`);
      return 1;
    }
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) {
      if (!cred) console.error("open-pr: Git no tiene credencial guardada para github.com y gh no tiene sesión. Identifícate con Git (un `git push` basta) o con `gh auth login`.");
      if (creating) console.error(`Para abrir el pull request a mano: ${manual}`);
    }
    return r.status ?? 1;
  }

  // Cualquier otro host: nivel base. La rama subida es la propuesta.
  console.error(
    [
      `open-pr: no hay herramienta de pull request para ${host || origin || "este remoto"}.`,
      creating ? `La rama \`${head}\` es la propuesta: si ya está subida, abre el pull request a mano en tu proveedor (${origin}).` : "Consulta los pull requests en la web de tu proveedor.",
    ].join("\n"),
  );
  return 2;
}

main().then((code) => {
  process.exitCode = code;
});
