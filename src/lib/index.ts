// Genera INDEX.md a partir de la cabecera de decisions/*.md
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface Decision {
  id: string;
  titulo: string;
  fecha: string;
  estado: string;
  area: string;
  sustituye: string;
  file: string;
}

export interface IndexResult {
  decisions: Decision[];
  /** Archivos sin cabecera válida, que quedan fuera del índice. */
  skipped: string[];
  indexPath: string;
}

/** Lee una cabecera sencilla de `clave: valor`. Quita comillas y comentarios `# ...`. */
export function parseFrontMatter(text: string): Record<string, string> | null {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const meta: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    const quoted = /^(["'])(.*)\1\s*(?:#.*)?$/.exec(value);
    if (quoted) value = quoted[2]!;
    else value = value.replace(/(^|\s)#.*$/, "").trim();
    meta[key] = value;
  }
  return meta;
}

export function readDecisions(root: string): { decisions: Decision[]; skipped: string[] } {
  const dir = join(root, "decisions");
  const decisions: Decision[] = [];
  const skipped: string[] = [];
  if (!existsSync(dir)) return { decisions, skipped };
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith(".md") || file.toLowerCase() === "readme.md") continue;
    const meta = parseFrontMatter(readFileSync(join(dir, file), "utf8"));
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
      file,
    });
  }
  // Los UUID no dan orden; se ordena por fecha.
  decisions.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.file.localeCompare(b.file));
  return { decisions, skipped };
}

export const shortId = (id: string): string => id.slice(0, 8);

const cell = (s: string): string => s.replace(/\|/g, "\\|");

export function buildIndex(root: string): IndexResult {
  const { decisions, skipped } = readDecisions(root);
  const rows = decisions.map(
    (d) => `| ${shortId(d.id)} | [${cell(d.titulo)}](decisions/${d.file}) | ${cell(d.area)} | ${cell(d.estado)} | ${d.fecha} |`,
  );
  const indexPath = join(root, "INDEX.md");
  writeFileSync(
    indexPath,
    [
      "# Índice de decisiones",
      "",
      "<!-- Generado por el plugin. No editar a mano. -->",
      "",
      decisions.length ? "" : "Todavía no hay ninguna decisión registrada.\n",
      "| ID | Decisión | Área | Estado | Fecha |",
      "| --- | --- | --- | --- | --- |",
      ...rows,
      "",
    ]
      .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
      .join("\n"),
  );
  return { decisions, skipped, indexPath };
}
