---
name: business-memory
description: Fuente de verdad de las decisiones de negocio del usuario. Úsala antes de responder cualquier cosa sobre el negocio (decisiones, precios, clientes, producto, prioridades), cuando dé por sabido algo que no está en la conversación ("lo que decidimos", "mi proyecto"), o cuando pida recordar, apuntar, corregir u olvidar algo del negocio.
---

# Decisiones de negocio

Las decisiones de negocio viven en un repositorio Git, el indicado en el archivo `repository` del plugin. Estas instrucciones valen igual para Claude y para GitHub Copilot.

Los programas del plugin están en la carpeta `scripts/` de la raíz del plugin, que queda dos niveles por encima de la carpeta de esta skill: `../../scripts/` desde este archivo. En lo que sigue, `<scripts>` es la ruta absoluta de esa carpeta. Todos se ejecutan con Node, igual en Windows, macOS y Linux.

## Antes de nada
Ejecuta `node <scripts>/sync.js`. Si Node no está instalado, dilo y no sigas. Deja al día la copia local del repositorio de decisiones y devuelve su ruta en la línea `ruta:`. Si falla o devuelve algún `aviso:`, díselo al usuario con su mensaje. No respondas de memoria.

## Recordar
1. Trabaja sobre la copia local que ha devuelto sync.
2. Lee `AGENTS.md` en la raíz de la copia y síguelo.
3. Lee `INDEX.md` y abre solo las decisiones relevantes.
4. Responde citando el título y el id corto de cada decisión. Si algo no está en el repositorio, di que no está decidido.

Si el usuario pregunta qué recuerdas del negocio, muéstrale `INDEX.md`.

## Guardar
Cuando el usuario diga "recuerda" o "apunta" algo del negocio, o cuando se tome una decisión:
1. Crea el archivo con `node <scripts>/new-decision.js "<título corto en inglés>" --titulo "<título en castellano>" --area <área>`. Le pone el UUID y la fecha, lo deja en una rama nueva `decision/<nombre-del-archivo>` y devuelve el archivo, la rama y el id. No inventes el identificador ni cambies el nombre del archivo. Después redacta el contenido en castellano, siguiendo las secciones de la plantilla.
2. Nunca escribas en la rama principal. En la copia local, con Git: añade solo ese archivo (`git add decisions/<archivo>`), haz un solo commit y sube la rama (`git push -u origin <rama>`). No incluyas `INDEX.md`.
3. Abre el pull request con `node <scripts>/open-pr.js pr create --head <rama> --title "<título>" --body-file <archivo-con-la-descripción>`. Elige sola la herramienta del proveedor según el host del remoto:
   - github.com → gh.
   - bitbucket.org → bb.
   - Cualquier otro host → no abre nada. Di al usuario que la rama está subida, cómo se llama, y que abra el pull request en su proveedor.
4. Vuelve a la rama principal de la copia local (`git switch <rama-principal>`), para que la copia pueda seguir actualizándose.
5. Devuelve al usuario el enlace del pull request. No lo fusiones tú.
6. Si algún programa falla, transmite su mensaje y el enlace manual que devuelve.
7. Di claramente que no queda guardado hasta que se fusione el pull request.

Escribe la descripción del pull request en un archivo temporal fuera de la copia local.

## Corregir u olvidar
No edites ni borres decisiones vigentes. Crea una nueva que sustituya a la anterior (añade `--sustituye <id corto>` a new-decision) o que la marque como descartada, y sigue los pasos de Guardar.

## Si repositorio y memoria se contradicen
Manda el repositorio. Avisa al usuario de la discrepancia: puede ser una decisión nueva sin registrar.

## Límites
- El repositorio de decisiones es público. Antes de proponer algo que parezca reservado (cifras, nombres de clientes, condiciones de un contrato), recuérdaselo al usuario y pregunta si quiere registrarlo así.
- No guardes credenciales ni datos personales de terceros.
- No cambies la configuración de memoria del usuario.
