import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { repoRoot, sh } from "./helpers.mjs";

const PR = (id, over = {}) => ({
  id,
  title: `PR ${id}`,
  description: "",
  state: "OPEN",
  source: { branch: { name: "decision/a" } },
  destination: { branch: { name: "main" } },
  author: { nickname: "tester", display_name: "Tester" },
  created_on: "2026-12-14T10:00:00Z",
  updated_on: "2026-12-14T10:00:00Z",
  links: { html: { href: `https://bitbucket.org/ws/repo/pull-requests/${id}` } },
  ...over,
});

let server;
let base;
let requests = [];
let mode = "basic"; // qué tipo de credencial acepta el servidor de pega

before(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const auth = req.headers.authorization ?? "";
      requests.push({ method: req.method, url: req.url, auth, body: body ? JSON.parse(body) : null });
      const send = (status, data) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(data));
      };
      const ok = mode === "basic" ? auth === `Basic ${Buffer.from("tester:secret").toString("base64")}` : auth === "Bearer secret";
      if (!ok) return send(401, { error: { message: "Unauthorized" } });
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/user") return send(200, { display_name: "Tester", nickname: "tester" });
      if (url.pathname === "/repositories/ws/repo") return send(200, { mainbranch: { name: "main" } });
      if (url.pathname === "/repositories/ws/repo/pullrequests" && req.method === "POST") {
        const b = JSON.parse(body);
        if (b.source.branch.name === "decision/duplicada") return send(400, { error: { message: "There are no changes to be pulled" } });
        return send(201, PR(7, { title: b.title, description: b.description }));
      }
      if (url.pathname === "/repositories/ws/repo/pullrequests") return send(200, { values: [PR(3), PR(4, { title: "Otra", source: { branch: { name: "decision/b" } } })] });
      if (url.pathname === "/repositories/ws/repo/pullrequests/3") return send(200, PR(3, { title: "Precio «base»: 40 €" }));
      send(404, { error: { message: "Not found" } });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "bb-test-"));
  sh(dir, "git", "init", "-q", "-b", "main");
  sh(dir, "git", "remote", "add", "origin", "https://bitbucket.org/ws/repo.git");
  // La credencial la da Git: aquí, un ayudante de pega en lugar de Git Credential Manager.
  sh(dir, "git", "config", "credential.helper", "");
  sh(dir, "git", "config", "--add", "credential.helper", '!f() { test "$1" = get && printf "username=tester\\npassword=secret\\n"; }; f');
  return dir;
}

function bb(cwd, args) {
  requests = [];
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [join(repoRoot, "scripts", "bb.js"), ...args], { cwd, env: { ...process.env, BB_API_URL: base, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } });
    let out = "";
    let err = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (err += c));
    p.on("close", (code) => resolve({ code, out: out.trim(), err: err.trim() }));
  });
}

test("pr create: comillas, varias líneas, tildes y eñes, rama con barra", async () => {
  mode = "basic";
  const dir = repo();
  const title = `Subir el "precio base" a 40 € — año 'ñandú'`;
  const body = "Primera línea.\n\nSegunda línea con \"comillas\", tildes (decisión) y eñes (año).\n- punto\n";
  writeFileSync(join(dir, "body.md"), body);
  const r = await bb(dir, ["pr", "create", "--head", "decision/base-price-3f2a9c1e", "--title", title, "--body-file", join(dir, "body.md")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, "https://bitbucket.org/ws/repo/pull-requests/7");
  assert.equal(r.err, "");
  const post = requests.find((q) => q.method === "POST");
  assert.deepEqual(post.body, { title, description: body, source: { branch: { name: "decision/base-price-3f2a9c1e" } }, destination: { branch: { name: "main" } } });
});

test("pr create: si falla, da el motivo, el enlace manual y código de salida distinto de cero", async () => {
  const dir = repo();
  const r = await bb(dir, ["pr", "create", "--head", "decision/duplicada", "--title", "x", "--body", "y", "--base", "main"]);
  assert.equal(r.code, 1);
  assert.equal(r.out, "");
  assert.match(r.err, /There are no changes to be pulled/);
  assert.match(r.err, /https:\/\/bitbucket\.org\/ws\/repo\/pull-requests\/new\?source=decision%2Fduplicada&dest=main/);
});

test("pr list: texto simple, --json y --jq integrado", async () => {
  const dir = repo();
  let r = await bb(dir, ["pr", "list", "--head", "decision/a"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^#3\tPR 3\tdecision\/a\tOPEN\thttps:\/\/bitbucket\.org\/ws\/repo\/pull-requests\/3$/m);
  assert.match(decodeURIComponent(requests[0].url), /q=source\.branch\.name="decision\/a" AND state="OPEN"/);
  r = await bb(dir, ["pr", "list", "--json", "number,title,headRefName,url"]);
  assert.deepEqual(JSON.parse(r.out)[1], { number: 4, title: "Otra", headRefName: "decision/b", url: "https://bitbucket.org/ws/repo/pull-requests/4" });
  r = await bb(dir, ["pr", "list", "--json", "number,url,headRefName", "--jq", '.[] | select(.headRefName == "decision/b") | .url']);
  assert.equal(r.out, "https://bitbucket.org/ws/repo/pull-requests/4");
  r = await bb(dir, ["pr", "list", "--json", "number", "--jq", "length"]);
  assert.equal(r.out, "2");
  r = await bb(dir, ["pr", "list", "--jq", ".[]"]);
  assert.equal(r.code, 1);
  r = await bb(dir, ["pr", "list", "--json", "nope"]);
  assert.match(r.err, /campo JSON desconocido: nope/);
});

test("pr view: estado y enlace, también con --jq", async () => {
  const dir = repo();
  let r = await bb(dir, ["pr", "view", "3"]);
  assert.match(r.out, /estado:\tOPEN/);
  assert.match(r.out, /url:\thttps:\/\/bitbucket\.org\/ws\/repo\/pull-requests\/3/);
  r = await bb(dir, ["pr", "view", "3", "--json", "title,state", "--jq", ".title"]);
  assert.equal(r.out, "Precio «base»: 40 €");
});

test("auth status acepta los dos tipos de credencial: usuario y token, u OAuth", async () => {
  const dir = repo();
  mode = "basic";
  let r = await bb(dir, ["auth", "status"]);
  assert.match(r.out, /Sesión iniciada como Tester \(tester\)/);
  assert.match(r.out, /usuario y token/);
  mode = "bearer";
  r = await bb(dir, ["auth", "status"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /OAuth/);
  mode = "basic";
});

test("no existe pr merge, y sin credencial falla con un mensaje claro", async () => {
  const dir = repo();
  let r = await bb(dir, ["pr", "merge", "3"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /no fusiona/);
  sh(dir, "git", "config", "--unset-all", "credential.helper");
  sh(dir, "git", "config", "credential.helper", "");
  r = await bb(dir, ["pr", "create", "--head", "decision/x", "--title", "t", "--body", "b"]);
  assert.equal(r.code, 1);
  assert.match(r.err, /Git no tiene una credencial válida para bitbucket\.org/);
  assert.match(r.err, /pull-requests\/new\?source=decision%2Fx/);
});
