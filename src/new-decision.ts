// new-decision: crea el archivo de una decisión con su UUID y su fecha, en una rama propia.
// Uso: node new-decision.js "<título corto en inglés>" [--titulo "<título>"] [--area <área>] [--sustituye <id>]
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { git } from "./lib/git";
import { parseFrontMatter, readDecisions } from "./lib/index";
import { clonePath } from "./lib/paths";

function fail(msg: string): never {
  console.error(`new-decision: ${msg}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const flags: Record<string, string> = {};
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (a.startsWith("--")) {
    const eq = a.indexOf("=");
    if (eq > 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
    else flags[a.slice(2)] = args[++i] ?? "";
  } else positional.push(a);
}

const shortTitle = positional.join(" ").trim();
if (!shortTitle) fail('falta el título corto en inglés. Ejemplo: node new-decision.js "base price"');

const slug = shortTitle
  .normalize("NFD")
  .replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "")
  .slice(0, 50)
  .replace(/-+$/, "");
if (!slug) fail("el título corto no contiene letras ni números.");

const root = clonePath();
if (!existsSync(join(root, ".git"))) fail(`no hay copia local en ${root}. Ejecuta antes sync.`);
const templatePath = join(root, "templates", "decision.md");
if (!existsSync(templatePath)) fail(`falta la plantilla ${templatePath}.`);

// La decisión sustituida se indica con su id completo, aunque se pase el corto.
let sustituye = flags.sustituye ?? "";
if (sustituye) {
  const matches = readDecisions(root).decisions.filter((d) => d.id.startsWith(sustituye));
  if (matches.length !== 1) fail(`--sustituye ${sustituye}: ${matches.length ? "coincide con varias decisiones" : "no coincide con ninguna decisión"}.`);
  sustituye = matches[0]!.id;
}

// Siempre se parte de la rama principal, limpia.
if (git(["status", "--porcelain"], { cwd: root }).stdout !== "") {
  fail(`la copia local (${root}) tiene cambios sin confirmar. Termina o descarta ese trabajo antes de crear otra decisión.`);
}
const main =
  git(["symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD"], { cwd: root }).stdout.replace(/^origin\//, "") ||
  git(["symbolic-ref", "--short", "-q", "HEAD"], { cwd: root }).stdout;
if (!main) fail("no se ha podido averiguar la rama principal.");

const id = randomUUID();
const d = new Date();
const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const name = `${slug}-${id.slice(0, 8)}`;
const file = `${name}.md`;
const branch = `decision/${name}`;

const base = git(["rev-parse", "--verify", "-q", `origin/${main}`], { cwd: root }).ok ? `origin/${main}` : main;
const sw = git(["switch", "--quiet", "--no-track", "-c", branch, base], { cwd: root });
if (!sw.ok) fail(`no se ha podido crear la rama ${branch}: ${sw.stderr}`);

const values: Record<string, string> = { id, fecha, estado: "propuesta", titulo: flags.titulo ?? "", area: flags.area ?? "", sustituye };
const template = readFileSync(templatePath, "utf8").replace(/\r\n/g, "\n");
const m = /^---\n([\s\S]*?)\n---\n?/.exec(template);
if (!m || !parseFrontMatter(template)) fail("la plantilla no tiene cabecera.");
const header = m[1]!
  .split("\n")
  .map((line) => {
    const i = line.indexOf(":");
    if (i <= 0) return line;
    const key = line.slice(0, i).trim();
    const value = key in values ? values[key]! : line.slice(i + 1).replace(/(^|\s)#.*$/, "").trim();
    return value ? `${key}: ${/[:#]/.test(value) ? JSON.stringify(value) : value}` : `${key}:`;
  })
  .join("\n");
let body = template.slice(m[0].length);
if (flags.titulo) body = body.replace(/^# .*$/m, `# ${flags.titulo}`);

mkdirSync(join(root, "decisions"), { recursive: true });
writeFileSync(join(root, "decisions", file), `---\n${header}\n---\n${body}`);

console.log(`archivo: decisions/${file}`);
console.log(`ruta: ${join(root, "decisions", file)}`);
console.log(`rama: ${branch}`);
console.log(`rama-principal: ${main}`);
console.log(`id: ${id}`);
console.log(`id-corto: ${id.slice(0, 8)}`);
