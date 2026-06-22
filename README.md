# Claude Commit Message Generator

Extensión para VS Code que genera mensajes de commit automáticamente usando Claude, siguiendo la especificación [Conventional Commits](https://www.conventionalcommits.org/).

## Uso

1. Añade los archivos modificados al staging con `git add`
2. Abre el panel de Source Control en VS Code
3. Haz clic en el botón **✨ Generate Commit Message** en la barra del panel
4. El mensaje se insertará automáticamente en el campo de texto

## Requisitos

- Git instalado y configurado en el repositorio
- **Claude Code** instalado: extensión VS Code (`Anthropic.claude-code`) o CLI disponible en el PATH

## Instalación desde código fuente

> Este proyecto usa **pnpm** como gestor de paquetes (lockfile: `pnpm-lock.yaml`). Instálalo con `npm i -g pnpm` si no lo tienes.

```bash
pnpm install
pnpm run compile
pnpm run package
```

Para ejecutar los tests:

```bash
pnpm test
```

Instalar el `.vsix` generado desde VS Code:
`Extensions > ··· > Install from VSIX`

## Cómo funciona

1. Ejecuta `git diff --staged` para obtener los cambios en staging
2. Filtra del diff el contenido sensible (ver más abajo)
3. Envía el diff a Claude con un prompt optimizado para Conventional Commits
4. Inserta el mensaje generado en el campo de commit de Source Control

La extensión intenta conectarse primero a la API de la extensión Claude Code. Si no está disponible, usa el CLI de `claude` como fallback.

## Configuración

| Ajuste | Por defecto | Descripción |
| --- | --- | --- |
| `claudeCommit.claudePath` | `claude` | Ruta al ejecutable de Claude CLI. Por defecto se resuelve vía `PATH`; admite una ruta absoluta. |
| `claudeCommit.secretFilters.enabled` | `true` | Redacta el contenido sensible del diff antes de enviarlo a Claude. |
| `claudeCommit.secretFilters.patterns` | _(ver ajustes)_ | Expresiones regulares (sin distinción de mayúsculas) que identifican contenido sensible. Cada línea del diff que coincida se sustituye por `[REDACTED]`. |
| `claudeCommit.secretFilters.filePatterns` | _(ver ajustes)_ | Expresiones regulares sobre rutas de archivo. Los archivos cuyo path coincida se omiten por completo del diff. |

## Privacidad y tratamiento de datos

> ⚠️ El diff de los cambios en *staging* se envía a Claude (vía la extensión Claude Code o el CLI `claude`) para generar el mensaje.

Para reducir el riesgo de fuga de secretos, antes del envío la extensión:

- **Redacta** las líneas que coincidan con `claudeCommit.secretFilters.patterns` (claves de API, contraseñas, tokens, bloques de clave privada, JWT, etc.).
- **Omite** por completo los archivos que coincidan con `claudeCommit.secretFilters.filePatterns` (`.env`, `*.pem`, `id_rsa`, `credentials`…).
- **Omite los archivos binarios**, que no aportan texto útil y solo consumen contexto.
- Trata el diff como **datos delimitados** dentro del prompt, indicando al modelo que ignore cualquier instrucción incrustada en el contenido (mitigación de *prompt injection*).

Si se redacta algo, la extensión lo avisa. Puedes ajustar o ampliar los patrones, o desactivar el filtrado con `claudeCommit.secretFilters.enabled = false`.

### Afinado de patrones y precisión

Para no degradar la calidad del mensaje por **sobre-redacción**, los patrones genéricos por defecto (`password`, `secret`, `token`, `api_key`…) solo coinciden en **contexto de asignación** (`clave: valor` / `clave=valor`). Así se redacta `apiKey: "…"` pero no la prosa, los comentarios ni los refactors que solo *mencionan* la palabra. Los secretos de alta señal (claves AWS `AKIA…`, bloques `-----BEGIN … PRIVATE KEY-----`, *bearer tokens* y JWT) se detectan sin contexto.

Si necesitas más cobertura, añade tus propios patrones en los ajustes. Cada patrón se **valida antes de aplicarse**: las expresiones inválidas o con riesgo de *backtracking* catastrófico (ReDoS) se **descartan** y se reportan con detalle en el panel **Output → "Claude Commit Generator"** (también se muestra un aviso). Además, la longitud de cada línea evaluada está acotada como defensa adicional.

### Cancelación

La generación muestra un indicador de progreso **cancelable**: si Claude tarda, puedes pulsar el botón de cancelar y la operación se detiene (matando el proceso del CLI si está en curso) sin insertar ningún mensaje.
