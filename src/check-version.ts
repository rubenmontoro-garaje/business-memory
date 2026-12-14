// check-version: hook de inicio de sesión. Comprueba que la copia local de las decisiones
// está en la misma versión que el repositorio. Nunca bloquea, nunca pide credenciales,
// y no dice nada cuando todo está al día.
import { isCopilotFormat, readHookInput } from "./lib/hook-io";
import { syncRepo } from "./lib/sync";

const input = readHookInput();

function finish(note: string): never {
  if (note) {
    const text = `[business-memory] ${note}`;
    if (isCopilotFormat(input)) console.log(JSON.stringify({ additionalContext: text }));
    else console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }));
  }
  process.exit(0);
}

try {
  const r = syncRepo({ networkTimeoutMs: 6_000, returnToDefaultBranch: false });
  const notes: string[] = [];
  if (r.status === "created") {
    notes.push(`Se ha creado la copia local del repositorio de decisiones de negocio en ${r.path} (${r.changedDecisions} decisiones).`);
  } else if (r.status === "updated") {
    notes.push(`La copia local de las decisiones de negocio (${r.path}) se ha actualizado: ${r.changedDecisions} decisiones han cambiado desde la última vez.`);
  }
  notes.push(...r.notes);
  finish(notes.join(" "));
} catch (e) {
  finish(`No se ha podido comprobar la copia local de las decisiones de negocio: ${(e as Error).message}`);
}
