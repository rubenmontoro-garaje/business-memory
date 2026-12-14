// bb: el sustituto de gh para Bitbucket Cloud. Solo el subconjunto que este sistema necesita.
//
//   bb auth status
//   bb pr create --head <rama> --title <t> --body-file <f> [--base <rama>]
//   bb pr list [--head <rama>] [--state open|merged|declined|all] [--json <campos>] [--jq <expr>]
//   bb pr view <número> [--json <campos>] [--jq <expr>]
//
// No fusiona: `bb pr merge` no existe, a propósito.
import { readFileSync } from "node:fs";
import { compile } from "@michaelhomer/jqjs";
import { git, gitCredential, type Credential } from "./git";
import { parseRemote } from "./paths";

const HOST = "bitbucket.org";

class BbError extends Error {
  constructor(
    message: string,
    public manualUrl?: string,
  ) {
    super(message);
  }
}

interface Parsed {
  positional: string[];
  flags: Record<string, string>;
}

const VALUE_FLAGS = new Set(["head", "base", "title", "body", "body-file", "json", "jq", "state", "repo", "limit"]);
const SHORT: Record<string, string> = { H: "head", B: "base", t: "title", b: "body", F: "body-file", q: "jq", s: "state", R: "repo", L: "limit" };

function parse(argv: string[]): Parsed {
  const positional: string[] = [];
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    let name = "";
    let value: string | undefined;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      name = eq > 0 ? a.slice(2, eq) : a.slice(2);
      if (eq > 0) value = a.slice(eq + 1);
    } else if (/^-[A-Za-z]$/.test(a)) {
      name = SHORT[a[1]!] ?? "";
      if (!name) throw new BbError(`opción desconocida: ${a}`);
    } else {
      positional.push(a);
      continue;
    }
    if (VALUE_FLAGS.has(name)) {
      if (value === undefined) {
        value = argv[++i];
        if (value === undefined) throw new BbError(`a la opción --${name} le falta su valor`);
      }
      flags[name] = value;
    } else if (name === "help") {
      flags.help = "true";
    } else {
      throw new BbError(`opción desconocida: --${name}`);
    }
  }
  return { positional, flags };
}

interface Repo {
  workspace: string;
  slug: string;
}

function repoFromOrigin(cwd: string, override?: string): Repo {
  let path = override ?? "";
  if (!path) {
    const origin = git(["remote", "get-url", "origin"], { cwd });
    if (!origin.ok) throw new BbError("no se ha encontrado el remoto `origin`. Ejecuta bb dentro del repositorio.");
    const remote = parseRemote(origin.stdout);
    if (!remote || remote.host !== HOST) throw new BbError(`el remoto origin (${origin.stdout}) no es de ${HOST}.`);
    path = remote.path;
  }
  const [workspace, slug] = path.split("/");
  if (!workspace || !slug) throw new BbError(`no se reconoce el repositorio: ${path}`);
  return { workspace, slug };
}

type AuthKind = "basic" | "bearer";

class Api {
  private kind: AuthKind | null = null;
  private cred: Credential | null = null;
  readonly base = (process.env.BB_API_URL || "https://api.bitbucket.org/2.0").replace(/\/+$/, "");

  constructor(private cwd: string) {}

  /** La credencial se pide a Git, por el mismo mecanismo que usa `git push`. */
  private credential(): Credential {
    if (!this.cred) {
      const interactive = process.env.GCM_INTERACTIVE !== "never" && process.env.GIT_TERMINAL_PROMPT !== "0";
      this.cred = gitCredential(HOST, { cwd: this.cwd, interactive });
      if (!this.cred) {
        throw new BbError(
          `Git no tiene una credencial válida para ${HOST}. Identifícate una vez con Git (por ejemplo con \`git push\`, que abre Git Credential Manager) y repite.`,
        );
      }
    }
    return this.cred;
  }

  get authKind(): AuthKind | null {
    return this.kind;
  }

  private header(kind: AuthKind): string {
    const c = this.credential();
    return kind === "bearer" ? `Bearer ${c.password}` : `Basic ${Buffer.from(`${c.username}:${c.password}`).toString("base64")}`;
  }

  /** GCM puede dar un token OAuth o un usuario con API token. Se aceptan los dos. */
  async request(method: string, path: string, body?: unknown): Promise<any> {
    const c = this.credential();
    const order: AuthKind[] = this.kind ? [this.kind] : c.username && !/^x-token-auth$/i.test(c.username) ? ["basic", "bearer"] : ["bearer", "basic"];
    let last: Response | null = null;
    for (const kind of order) {
      let res: Response;
      try {
        res = await fetch(`${this.base}${path}`, {
          method,
          headers: {
            Authorization: this.header(kind),
            Accept: "application/json",
            ...(body === undefined ? {} : { "Content-Type": "application/json; charset=utf-8" }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (e) {
        throw new BbError(`no se ha podido conectar con Bitbucket: ${(e as Error).message}`);
      }
      if (res.status === 401) {
        last = res;
        continue;
      }
      this.kind = kind;
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        /* respuesta no JSON */
      }
      if (!res.ok) {
        const msg = data?.error?.message ?? text.slice(0, 300) ?? res.statusText;
        const detail = data?.error?.fields ? ` ${JSON.stringify(data.error.fields)}` : "";
        const hint = res.status === 403 ? " La credencial de Git no tiene permiso para esta operación (hace falta permiso de pull requests)." : "";
        throw new BbError(`Bitbucket ha respondido ${res.status}: ${msg}${detail}.${hint}`);
      }
      return data;
    }
    throw new BbError(
      `Bitbucket ha rechazado la credencial que Git tiene para ${HOST} (${last?.status ?? 401}). Puede haber caducado: vuelve a identificarte con Git y repite.`,
    );
  }
}

// --- Campos al estilo de gh ---
const FIELDS: Record<string, (pr: any) => unknown> = {
  number: (pr) => pr.id,
  title: (pr) => pr.title,
  body: (pr) => pr.description ?? "",
  state: (pr) => String(pr.state ?? "").toUpperCase(),
  url: (pr) => pr.links?.html?.href ?? "",
  headRefName: (pr) => pr.source?.branch?.name ?? "",
  baseRefName: (pr) => pr.destination?.branch?.name ?? "",
  author: (pr) => ({ login: pr.author?.nickname ?? pr.author?.username ?? "", name: pr.author?.display_name ?? "" }),
  createdAt: (pr) => pr.created_on ?? "",
  updatedAt: (pr) => pr.updated_on ?? "",
  isDraft: (pr) => Boolean(pr.draft),
};

function pick(pr: any, fields: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) out[f] = FIELDS[f]!(pr);
  return out;
}

function jsonFields(flags: Record<string, string>): string[] | null {
  if (flags.jq !== undefined && flags.json === undefined) throw new BbError("--jq necesita --json <campos>.");
  if (flags.json === undefined) return null;
  const fields = flags.json.split(",").map((f) => f.trim()).filter(Boolean);
  const unknown = fields.filter((f) => !(f in FIELDS));
  if (!fields.length || unknown.length) {
    throw new BbError(`campo JSON desconocido: ${unknown.join(", ") || "(ninguno)"}. Campos disponibles: ${Object.keys(FIELDS).join(", ")}.`);
  }
  return fields;
}

function printJson(data: unknown, expr: string | undefined, out: (s: string) => void): void {
  if (expr === undefined) {
    out(JSON.stringify(data));
    return;
  }
  let results: unknown[];
  try {
    results = [...compile(expr)(data)];
  } catch (e) {
    throw new BbError(`expresión de --jq no válida: ${(e as Error).message}`);
  }
  // Como gh: las cadenas se imprimen tal cual; lo demás, como JSON.
  for (const r of results) out(typeof r === "string" ? r : JSON.stringify(r));
}

const HELP = `bb: pull requests de Bitbucket Cloud con la misma interfaz que gh.

  bb auth status
  bb pr create --head <rama> --title <título> --body-file <archivo> [--base <rama>]
  bb pr list [--head <rama>] [--state open|merged|declined|all] [--json <campos>] [--jq <expresión>]
  bb pr view <número> [--json <campos>] [--jq <expresión>]

Campos de --json: ${Object.keys(FIELDS).join(", ")}
El repositorio se deduce del remoto origin. La credencial es la que Git ya tiene para bitbucket.org.
No existe bb pr merge.`;

async function run(argv: string[], cwd: string, out: (s: string) => void): Promise<void> {
  const { positional, flags } = parse(argv);
  const [group, action, arg] = positional;
  if (flags.help || !group || group === "help") {
    out(HELP);
    return;
  }
  const api = new Api(cwd);

  if (group === "auth" && action === "status") {
    const user = await api.request("GET", "/user");
    out(HOST);
    out(`  ✓ Sesión iniciada como ${user?.display_name ?? "?"} (${user?.nickname ?? user?.username ?? user?.account_id ?? "?"})`);
    out(`  - Credencial de Git, tipo ${api.authKind === "bearer" ? "OAuth" : "usuario y token"}`);
    return;
  }

  if (group !== "pr") throw new BbError(`orden desconocida: ${positional.join(" ")}. Prueba \`bb --help\`.`);
  if (action === "merge") throw new BbError("bb no fusiona pull requests, a propósito. La fusión la hace quien aprueba, en Bitbucket.");

  const repo = repoFromOrigin(cwd, flags.repo);
  const repoPath = `/repositories/${encodeURIComponent(repo.workspace)}/${encodeURIComponent(repo.slug)}`;
  const web = `https://${HOST}/${repo.workspace}/${repo.slug}`;

  if (action === "create") {
    const head = flags.head || git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd }).stdout;
    if (!head) throw new BbError("falta --head <rama>.");
    const manual = (base?: string) => `${web}/pull-requests/new?source=${encodeURIComponent(head)}${base ? `&dest=${encodeURIComponent(base)}` : ""}`;
    try {
      if (!flags.title) throw new BbError("falta --title <título>.");
      let description = flags.body ?? "";
      if (flags["body-file"] !== undefined) {
        try {
          description = readFileSync(flags["body-file"] === "-" ? 0 : flags["body-file"], "utf8");
        } catch (e) {
          throw new BbError(`no se puede leer --body-file: ${(e as Error).message}`);
        }
      }
      // Rama de destino por defecto: la principal del repositorio.
      const base = flags.base || (await api.request("GET", repoPath))?.mainbranch?.name;
      if (!base) throw new BbError("no se ha podido averiguar la rama principal; indícala con --base.");
      try {
        const pr = await api.request("POST", `${repoPath}/pullrequests`, {
          title: flags.title,
          description,
          source: { branch: { name: head } },
          destination: { branch: { name: base } },
        });
        out(pr?.links?.html?.href ?? `${web}/pull-requests/${pr?.id}`);
      } catch (e) {
        throw new BbError((e as Error).message, manual(base));
      }
    } catch (e) {
      throw new BbError((e as Error).message, (e as BbError).manualUrl ?? manual());
    }
    return;
  }

  if (action === "list") {
    const fields = jsonFields(flags);
    const state = (flags.state ?? "open").toLowerCase();
    const clauses: string[] = [];
    if (flags.head) clauses.push(`source.branch.name="${flags.head.replace(/(["\\])/g, "\\$1")}"`);
    if (state !== "all") {
      const map: Record<string, string> = { open: "OPEN", merged: "MERGED", declined: "DECLINED", closed: "DECLINED" };
      if (!map[state]) throw new BbError(`--state no válido: ${state}. Usa open, merged, declined o all.`);
      clauses.push(`state="${map[state]}"`);
    } else {
      clauses.push('(state="OPEN" OR state="MERGED" OR state="DECLINED" OR state="SUPERSEDED")');
    }
    const limit = Math.min(Math.max(Number(flags.limit ?? 30) || 30, 1), 50);
    const data = await api.request("GET", `${repoPath}/pullrequests?pagelen=${limit}&q=${encodeURIComponent(clauses.join(" AND "))}`);
    const prs: any[] = data?.values ?? [];
    if (fields) {
      printJson(prs.map((pr) => pick(pr, fields)), flags.jq, out);
      return;
    }
    for (const pr of prs) out(`#${pr.id}\t${pr.title}\t${pr.source?.branch?.name ?? ""}\t${String(pr.state).toUpperCase()}\t${pr.links?.html?.href ?? ""}`);
    return;
  }

  if (action === "view") {
    if (!arg || !/^\d+$/.test(arg)) throw new BbError("uso: bb pr view <número>");
    const fields = jsonFields(flags);
    const pr = await api.request("GET", `${repoPath}/pullrequests/${arg}`);
    if (fields) {
      printJson(pick(pr, fields), flags.jq, out);
      return;
    }
    out(`título:\t${pr.title}`);
    out(`estado:\t${String(pr.state).toUpperCase()}`);
    out(`ramas:\t${pr.source?.branch?.name} → ${pr.destination?.branch?.name}`);
    out(`autor:\t${pr.author?.display_name ?? ""}`);
    out(`url:\t${pr.links?.html?.href ?? ""}`);
    return;
  }

  throw new BbError(`orden desconocida: ${positional.join(" ")}. Prueba \`bb --help\`.`);
}

/** Devuelve el código de salida. La salida limpia va por stdout; los errores, por stderr. */
export async function bbMain(argv: string[], cwd: string = process.cwd()): Promise<number> {
  try {
    await run(argv, cwd, (s) => console.log(s));
    return 0;
  } catch (e) {
    console.error(`bb: ${(e as Error).message}`);
    const manual = (e as BbError).manualUrl;
    if (manual) console.error(`Para abrir el pull request a mano: ${manual}`);
    return 1;
  }
}
