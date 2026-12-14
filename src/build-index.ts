// build-index: regenera INDEX.md en la copia local.
// Uso: node build-index.js [ruta-de-la-copia]
import { existsSync } from "node:fs";
import { buildIndex } from "./lib/index";
import { clonePath } from "./lib/paths";

const root = process.argv[2] ?? clonePath();
if (!existsSync(root)) {
  console.error(`build-index: no existe ${root}. Ejecuta antes sync.`);
  process.exit(1);
}
const r = buildIndex(root);
for (const f of r.skipped) console.error(`aviso: decisions/${f} no tiene una cabecera válida y queda fuera del índice.`);
console.log(`INDEX.md actualizado: ${r.decisions.length} decisiones (${r.indexPath})`);
