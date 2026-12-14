import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sandbox } from "./helpers.mjs";

const claude = (s, file, content, tool = "Write") =>
  s.run("memory-hook", [], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: tool === "Write" ? { file_path: file, content } : { file_path: file, old_string: "x", new_string: content } }) });

const copilot = (s, args, toolName = "store_memory") => s.run("memory-hook", [], { input: JSON.stringify({ timestamp: 1, cwd: "/", toolName, toolArgs: args }) });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("Claude Code: lo que no es memoria pasa sin más, y el índice MEMORY.md también", () => {
  const s = sandbox();
  s.run("sync");
  const mem = join(s.userHome, ".claude", "projects", "-proj", "memory");
  for (const [file, tool] of [[join(s.dir, "src", "a.ts"), "Write"], [join(mem, "MEMORY.md"), "Edit"], [join(s.userHome, ".claude", "settings.json"), "Write"]]) {
    const r = claude(s, file, "contenido", tool);
    assert.equal(r.code, 0);
    assert.equal(r.out, "", file);
  }
  const bash = s.run("memory-hook", [], { input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } }) });
  assert.equal(bash.out, "");
});

test("Claude Code: cada escritura en memoria se detiene una vez y pasa al repetirla", async () => {
  const s = sandbox();
  s.run("sync");
  const file = join(s.userHome, ".claude", "projects", "-proj", "memory", "precio.md");
  const first = claude(s, file, "El precio base es 40 €");
  assert.equal(first.code, 0);
  const d = JSON.parse(first.out).hookSpecificOutput;
  assert.equal(d.hookEventName, "PreToolUse");
  assert.equal(d.permissionDecision, "deny");
  assert.match(d.permissionDecisionReason, /detenida UNA vez/);
  assert.match(d.permissionDecisionReason, /Precio base \(11111111\)/);
  assert.match(d.permissionDecisionReason, /AGENTS\.md/);
  // El mismo intento visto dos veces seguidas (dos hooks) se sigue deteniendo.
  assert.equal(JSON.parse(claude(s, file, "El precio base es 40 €").out).hookSpecificOutput.permissionDecision, "deny");
  await wait(2200);
  // El reintento pasa, y nunca se responde "allow" para no saltarse los permisos normales.
  const second = claude(s, file, "El precio base es 40 €");
  assert.equal(second.code, 0);
  assert.equal(second.out, "");
  // Otro contenido se vuelve a detener.
  assert.equal(JSON.parse(claude(s, file, "El precio base es 45 €").out).hookSpecificOutput.permissionDecision, "deny");
  // También con Edit.
  assert.equal(JSON.parse(claude(s, file, "otra cosa", "Edit").out).hookSpecificOutput.permissionDecision, "deny");
});

test("Copilot CLI: store_memory se detiene una vez, con toolArgs como texto o como objeto", async () => {
  const s = sandbox();
  s.run("sync");
  const other = copilot(s, JSON.stringify({ command: "ls" }), "bash");
  assert.equal(other.out, "");
  const first = copilot(s, JSON.stringify({ fact: "Trabajamos solo con clientes B2B" }));
  const d = JSON.parse(first.out);
  assert.equal(d.permissionDecision, "deny");
  assert.match(d.permissionDecisionReason, /detenida UNA vez/);
  assert.equal(JSON.parse(copilot(s, { fact: "Otro dato" }).out).permissionDecision, "deny");
  await wait(2200);
  assert.equal(copilot(s, JSON.stringify({ fact: "Trabajamos solo con clientes B2B" })).out, "");
});

test("sin copia local ni acceso al repositorio: deja pasar y avisa", () => {
  const s = sandbox();
  writeFileSync(join(s.plugin, "repository"), join(s.dir, "no-existe.git") + "\n");
  const file = join(s.userHome, ".claude", "projects", "-proj", "memory", "dato.md");
  const r = claude(s, file, "Un dato");
  assert.equal(r.code, 0);
  const out = JSON.parse(r.out);
  assert.equal(out.hookSpecificOutput, undefined);
  assert.match(out.systemMessage, /no se ha comprobado/);
  const c = copilot(s, { fact: "Un dato" });
  assert.equal(c.code, 0);
  assert.equal(c.out, "");
  assert.match(c.err, /no se ha comprobado/);
});

test("sin copia local pero con acceso: la crea y detiene la escritura", () => {
  const s = sandbox();
  const file = join(s.userHome, ".claude", "projects", "-proj", "memory", "dato.md");
  const r = claude(s, file, "Un dato");
  assert.equal(JSON.parse(r.out).hookSpecificOutput.permissionDecision, "deny");
  assert.ok(existsSync(join(s.clone, "INDEX.md")));
});
