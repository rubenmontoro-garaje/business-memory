# business-memory

Memoria de negocio para Claude Code y GitHub Copilot CLI. Las decisiones no se guardan en la memoria del asistente: viven en un repositorio Git, y este plugin es la herramienta para consultarlas y proponerlas.

El plugin no contiene decisiones. Solo lleva la dirección del repositorio donde están, en el archivo [`repository`](repository): ahora mismo, <https://github.com/rubenmontoro-garaje/business-decisions>.

## Qué hace

- **Skill `business-memory`.** Antes de responder sobre el negocio, el asistente actualiza una copia local del repositorio de decisiones, lee su índice y responde citando el título y el id corto de cada decisión. Cuando le dices "apunta esto", redacta la decisión y abre un pull request. No fusiona nunca.
- **Hook de inicio de sesión.** Comprueba que la copia local está en la misma versión que el repositorio. No dice nada si está al día, y nunca bloquea ni pide credenciales.
- **Hook de memoria.** Detiene una vez cada escritura en la memoria del asistente y le ordena comprobar si es una decisión de negocio y si contradice una vigente. Si no la contradice, el asistente repite la escritura y pasa. Si la contradice, no se guarda y el asistente avisa.

## Requisitos

- Node.js 18 o posterior. Es el único requisito propio del plugin.
- Git, con acceso por HTTPS al repositorio de decisiones. Leer no necesita credenciales porque el repositorio es público; subir ramas, sí.
- Para abrir pull requests en GitHub, [`gh`](https://cli.github.com). No hace falta iniciar sesión en `gh`: el plugin le pasa la credencial que Git ya tiene.

## Instalación

Se hace una vez por ordenador.

**Claude Code**

```text
claude plugin marketplace add rubenmontoro-garaje/business-memory
claude plugin install business-memory@business-memory
```

**GitHub Copilot CLI**

```text
copilot plugin marketplace add rubenmontoro-garaje/business-memory
copilot plugin install business-memory@business-memory
```

Para que el hook de memoria actúe en Copilot CLI, la memoria tiene que estar activada (`/memory on`).

Copilot CLI pide permiso para leer fuera de la carpeta de trabajo. La primera vez que la skill lea las decisiones, aprueba el acceso a `~/.business-memory`, o arranca con `copilot --add-dir ~/.business-memory`.

## Actualización

```text
claude plugin marketplace update business-memory
claude plugin update business-memory@business-memory

copilot plugin marketplace update business-memory
copilot plugin update business-memory
```

## Uso

- Pregunta por el negocio con normalidad. Si el asistente no usa la skill por su cuenta, invócala: `/business-memory` en Copilot CLI y `/business-memory:business-memory` en Claude Code.
- "Apunta esto" o "recuerda que…" sobre algo del negocio termina en un pull request. La decisión no existe hasta que se fusiona.
- "Eso ya no es así" crea una decisión nueva que sustituye a la anterior. Las vigentes no se editan.

## Dónde guarda cosas en tu ordenador

| Ruta | Qué es |
| --- | --- |
| `~/.business-memory/business-decisions/` | Copia local del repositorio de decisiones. Aquí se genera `INDEX.md`, que no está en el repositorio |
| `~/.business-memory/state/` | Estado del hook de memoria: qué contenidos ha detenido en los últimos minutos y cuándo se comprobó la copia |

## Si tienes varias cuentas en el mismo proveedor

Git Credential Manager pregunta qué cuenta usar cuando tiene más de una para el mismo host. Para que no pregunte, fija la cuenta en la copia local:

```text
git -C ~/.business-memory/business-decisions config credential.https://github.com.username TU-USUARIO
```

## Proveedores

| Host del repositorio de decisiones | Pull request |
| --- | --- |
| `github.com` | Lo abre `gh` |
| `bitbucket.org` (Bitbucket Cloud) | Lo abre `bb`, incluido en el plugin |
| Cualquier otro | La rama subida es la propuesta; el pull request se abre a mano |

Leer decisiones, proponer cambios en una rama y los dos hooks funcionan con cualquier repositorio Git.

### `bb`

Sustituto de `gh` para Bitbucket Cloud, con el subconjunto que este plugin necesita y los mismos nombres de opciones:

```text
node scripts/bb.js auth status
node scripts/bb.js pr create --head <rama> --title <título> --body-file <archivo> [--base <rama>]
node scripts/bb.js pr list [--head <rama>] [--json <campos>] [--jq <expresión>]
node scripts/bb.js pr view <número> [--json <campos>] [--jq <expresión>]
```

Usa la credencial que Git tiene para `bitbucket.org`, sea OAuth o usuario y API token. `--jq` funciona sin tener `jq` instalado. No existe `bb pr merge`, a propósito.

## Cambio de plataforma

Si el repositorio de decisiones se muda, se cambia la línea del archivo `repository` y se publica una versión nueva del plugin. En el siguiente uso, cada ordenador que haya actualizado reapunta su copia local al sitio nuevo.

## Desarrollo

Los programas se escriben en TypeScript, en `src/`, y el plugin incluye el resultado ya empaquetado en `scripts/`, con sus dependencias dentro. Quien instala el plugin no ejecuta ningún paso de instalación de paquetes.

```text
npm install
npm run check    # tipos, empaquetado y pruebas
```

Antes de publicar una versión hay que regenerar `scripts/` con `npm run build` y subir el número de versión en `plugin.json` y en `.claude-plugin/plugin.json`. La integración continua falla si `scripts/` no está regenerado.

| Archivo | Para qué |
| --- | --- |
| `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | Manifiesto y catálogo para Claude Code. Copilot CLI usa el mismo catálogo |
| `plugin.json` | Manifiesto para Copilot CLI |
| `hooks/hooks.json` | Hooks de Claude Code |
| `com.github.copilot/hooks/hooks.json` | Hooks de Copilot CLI |
| `skills/business-memory/SKILL.md` | La skill, común a los dos sistemas |
| `scripts/` | Programas empaquetados: `sync`, `check-version`, `build-index`, `new-decision`, `memory-hook`, `open-pr`, `bb` |

`bb` incluye [jqjs](https://github.com/mwh/jqjs) (licencia MIT) como motor de `--jq`.
