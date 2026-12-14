import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { decision, sandbox, sh } from "./helpers.mjs";

test("sync crea la copia local, genera el índice y devuelve la ruta", () => {
  const s = sandbox();
  const r = s.run("sync");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, new RegExp(`^ruta: ${s.clone.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
  assert.match(r.out, /estado: copia local creada/);
  const index = readFileSync(join(s.clone, "INDEX.md"), "utf8");
  assert.match(index, /\| 11111111 \| \[Precio base\]\(decisions\/base-price-11111111\.md\) \| precios \| vigente \| 2026-11-02 \|/);
  assert.doesNotMatch(index, /README/);
  // El índice no puede entrar en ningún commit.
  assert.equal(sh(s.clone, "git", "status", "--porcelain"), "");
});

test("sync: al día no cambia nada; por detrás, actualiza y regenera el índice por fecha", () => {
  const s = sandbox();
  s.run("sync");
  assert.match(s.run("sync").out, /estado: al día/);
  s.push("decisions/old-rule-22222222.md", decision({ id: "22222222-2222-4222-8222-222222222222", titulo: "Regla antigua", fecha: "2026-01-15", estado: "sustituida", area: "ventas" }));
  const r = s.run("sync");
  assert.match(r.out, /estado: actualizada \(1 decisiones han cambiado\)/);
  const rows = readFileSync(join(s.clone, "INDEX.md"), "utf8").split("\n").filter((l) => /^\| [0-9a-f]{8} /.test(l));
  assert.deepEqual(rows.map((l) => l.slice(2, 10)), ["22222222", "11111111"]);
});

test("build-index deja fuera los archivos sin cabecera válida y avisa", () => {
  const s = sandbox();
  s.run("sync");
  writeFileSync(join(s.clone, "decisions", "broken.md"), "# sin cabecera\n");
  const r = s.run("build-index");
  assert.equal(r.code, 0);
  assert.match(r.err, /decisions\/broken\.md no tiene una cabecera válida/);
  assert.match(r.out, /INDEX\.md actualizado: 1 decisiones/);
});

test("sync no toca una copia con trabajo local, y vuelve a la rama principal si está limpia", () => {
  const s = sandbox();
  s.run("sync");
  s.push("decisions/new-33333333.md", decision({ id: "33333333-3333-4333-8333-333333333333", titulo: "Nueva", fecha: "2026-12-01" }));
  writeFileSync(join(s.clone, "decisions", "draft.md"), "borrador\n");
  let r = s.run("sync");
  assert.match(r.out, /estado: NO actualizada/);
  assert.match(r.out, /cambios sin confirmar/);
  assert.ok(!existsSync(join(s.clone, "decisions", "new-33333333.md")));
  // check-version tampoco la toca si está en una rama de decisión, aunque esté limpia.
  sh(s.clone, "git", "switch", "-q", "-c", "decision/draft");
  sh(s.clone, "git", "add", "-A");
  sh(s.clone, "git", "-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "borrador");
  r = s.run("check-version", [], { input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup" }) });
  assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /está en la rama `decision\/draft`/);
  assert.ok(!existsSync(join(s.clone, "decisions", "new-33333333.md")));
  // sync, al usar la skill, sí vuelve a la principal porque no se pierde nada.
  r = s.run("sync");
  assert.match(r.out, /estado: actualizada/);
  assert.equal(sh(s.clone, "git", "symbolic-ref", "--short", "HEAD"), "main");
  assert.ok(existsSync(join(s.clone, "decisions", "new-33333333.md")));
});

test("cambio de plataforma: sync reapunta la copia a la URL nueva del plugin", () => {
  const s = sandbox();
  s.run("sync");
  const moved = join(s.dir, "moved.git");
  sh(s.dir, "git", "clone", "-q", "--bare", s.remote, moved);
  sh(s.author, "git", "remote", "set-url", "origin", moved);
  s.push("decisions/after-move-44444444.md", decision({ id: "44444444-4444-4444-8444-444444444444", titulo: "Tras la mudanza", fecha: "2026-12-10" }));
  writeFileSync(join(s.plugin, "repository"), moved + "\n");
  const r = s.run("sync");
  assert.match(r.out, /se ha mudado/);
  assert.match(r.out, /estado: actualizada/);
  assert.equal(sh(s.clone, "git", "remote", "get-url", "origin"), moved);
  assert.ok(existsSync(join(s.clone, "decisions", "after-move-44444444.md")));
});

test("sin acceso al repositorio: no bloquea, avisa y dice de cuándo es la copia", () => {
  const s = sandbox();
  s.run("sync");
  writeFileSync(join(s.plugin, "repository"), join(s.dir, "no-existe.git") + "\n");
  const r = s.run("sync");
  assert.equal(r.code, 0);
  assert.match(r.out, /estado: NO comprobada/);
  assert.match(r.out, /La copia local es del \d{4}-\d{2}-\d{2}/);
  const hook = s.run("check-version", [], { input: JSON.stringify({ sessionId: "x", timestamp: 1, source: "new" }) });
  assert.equal(hook.code, 0);
  assert.match(JSON.parse(hook.out).additionalContext, /No se ha podido comprobar/);
});

test("check-version: crea la copia si falta, y calla cuando todo está al día", () => {
  const s = sandbox();
  let r = s.run("check-version", [], { input: JSON.stringify({ hook_event_name: "SessionStart", source: "startup" }) });
  assert.equal(r.code, 0);
  assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /Se ha creado la copia local/);
  r = s.run("check-version", [], { input: JSON.stringify({ hook_event_name: "SessionStart", source: "resume" }) });
  assert.equal(r.code, 0);
  assert.equal(r.out, "");
  s.push("decisions/b-55555555.md", decision({ id: "55555555-5555-4555-8555-555555555555", titulo: "B", fecha: "2026-12-11" }));
  r = s.run("check-version", [], { input: JSON.stringify({ sessionId: "x", timestamp: 1, source: "startup" }) });
  assert.match(JSON.parse(r.out).additionalContext, /1 decisiones han cambiado/);
});

test("new-decision crea el archivo con UUID y fecha en una rama propia", () => {
  const s = sandbox();
  s.run("sync");
  const r = s.run("new-decision", ["Précio  Base: 2027!", "--titulo", "Precio base: 2027", "--area", "precios", "--sustituye", "11111111"]);
  assert.equal(r.code, 0, r.err);
  const file = /^archivo: (decisions\/(precio-base-2027-([0-9a-f]{8})\.md))$/m.exec(r.out);
  assert.ok(file, r.out);
  const id = /^id: (.+)$/m.exec(r.out)[1];
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id.slice(0, 8), file[3]);
  assert.equal(sh(s.clone, "git", "symbolic-ref", "--short", "HEAD"), `decision/precio-base-2027-${file[3]}`);
  const text = readFileSync(join(s.clone, file[1]), "utf8");
  const today = new Date();
  const fecha = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  assert.match(text, new RegExp(`^---\\nid: ${id}\\ntitulo: "Precio base: 2027"\\nfecha: ${fecha}\\nestado: propuesta\\narea: precios\\nsustituye: 11111111-1111-4111-8111-111111111111\\n---\\n`));
  assert.match(text, /^# Precio base: 2027$/m);
  assert.doesNotMatch(text.split("---")[1], /#/);
  // Una propuesta sin fusionar aparece en el índice local como propuesta, con su título entre comillas bien leído.
  assert.match(s.run("build-index").out, /2 decisiones/);
  assert.match(readFileSync(join(s.clone, "INDEX.md"), "utf8"), /\[Precio base: 2027\]/);
  // Con trabajo a medias no se empieza otra decisión.
  assert.equal(s.run("new-decision", ["other"]).code, 1);
});
