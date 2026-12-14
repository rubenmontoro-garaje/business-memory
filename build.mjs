// Empaqueta cada programa de src/ en un único archivo de scripts/, con sus dependencias dentro.
import { build } from "esbuild";

const entries = ["sync", "check-version", "build-index", "new-decision", "memory-hook", "open-pr", "bb"];

await build({
  entryPoints: entries.map((name) => `src/${name}.ts`),
  outdir: "scripts",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  legalComments: "inline",
  banner: { js: "// Generado con `npm run build` a partir de src/. No editar a mano." },
  logLevel: "info",
});
