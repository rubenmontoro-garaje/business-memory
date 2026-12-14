// Generado con `npm run build` a partir de src/. No editar a mano.
"use strict";

// src/build-index.ts
var import_node_fs2 = require("node:fs");

// src/lib/index.ts
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");
function parseFrontMatter(text) {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    const quoted = /^(["'])(.*)\1\s*(?:#.*)?$/.exec(value);
    if (quoted) value = quoted[2];
    else value = value.replace(/(^|\s)#.*$/, "").trim();
    meta[key] = value;
  }
  return meta;
}
function readDecisions(root2) {
  const dir = (0, import_node_path.join)(root2, "decisions");
  const decisions = [];
  const skipped = [];
  if (!(0, import_node_fs.existsSync)(dir)) return { decisions, skipped };
  for (const file of (0, import_node_fs.readdirSync)(dir).sort()) {
    if (!file.endsWith(".md") || file.toLowerCase() === "readme.md") continue;
    const meta = parseFrontMatter((0, import_node_fs.readFileSync)((0, import_node_path.join)(dir, file), "utf8"));
    if (!meta || !meta.id || !meta.estado) {
      skipped.push(file);
      continue;
    }
    decisions.push({
      id: meta.id,
      titulo: meta.titulo || file,
      fecha: meta.fecha ?? "",
      estado: meta.estado,
      area: meta.area ?? "",
      sustituye: meta.sustituye ?? "",
      file
    });
  }
  decisions.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.file.localeCompare(b.file));
  return { decisions, skipped };
}
var shortId = (id) => id.slice(0, 8);
var cell = (s) => s.replace(/\|/g, "\\|");
function buildIndex(root2) {
  const { decisions, skipped } = readDecisions(root2);
  const rows = decisions.map(
    (d) => `| ${shortId(d.id)} | [${cell(d.titulo)}](decisions/${d.file}) | ${cell(d.area)} | ${cell(d.estado)} | ${d.fecha} |`
  );
  const indexPath = (0, import_node_path.join)(root2, "INDEX.md");
  (0, import_node_fs.writeFileSync)(
    indexPath,
    [
      "# \xCDndice de decisiones",
      "",
      "<!-- Generado por el plugin. No editar a mano. -->",
      "",
      decisions.length ? "" : "Todav\xEDa no hay ninguna decisi\xF3n registrada.\n",
      "| ID | Decisi\xF3n | \xC1rea | Estado | Fecha |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
      ""
    ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n")
  );
  return { decisions, skipped, indexPath };
}

// src/lib/paths.ts
var import_node_os = require("node:os");
var import_node_path2 = require("node:path");
function homeDir() {
  return process.env.BUSINESS_MEMORY_HOME || (0, import_node_path2.join)((0, import_node_os.homedir)(), ".business-memory");
}
function clonePath() {
  return (0, import_node_path2.join)(homeDir(), "business-decisions");
}

// src/build-index.ts
var root = process.argv[2] ?? clonePath();
if (!(0, import_node_fs2.existsSync)(root)) {
  console.error(`build-index: no existe ${root}. Ejecuta antes sync.`);
  process.exit(1);
}
var r = buildIndex(root);
for (const f of r.skipped) console.error(`aviso: decisions/${f} no tiene una cabecera v\xE1lida y queda fuera del \xEDndice.`);
console.log(`INDEX.md actualizado: ${r.decisions.length} decisiones (${r.indexPath})`);
