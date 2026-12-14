// sync: deja al día la copia local del repositorio de decisiones y devuelve su ruta.
// Uso: node sync.js
import { syncRepo } from "./lib/sync";

const r = syncRepo({ networkTimeoutMs: 30_000, returnToDefaultBranch: true });

const estado: Record<string, string> = {
  created: "copia local creada",
  updated: `actualizada (${r.changedDecisions} decisiones han cambiado)`,
  current: "al día",
  untouched: "NO actualizada: tiene trabajo local",
  unverified: "NO comprobada",
};

if (!r.exists) {
  console.error(["sync: no hay copia local del repositorio de decisiones.", ...r.notes].join("\n"));
  process.exit(1);
}

console.log(`ruta: ${r.path}`);
console.log(`repositorio: ${r.url}`);
console.log(`estado: ${estado[r.status]}`);
console.log(`ultimo-commit: ${r.lastCommit || "(ninguno)"}`);
for (const n of r.notes) console.log(`aviso: ${n}`);
