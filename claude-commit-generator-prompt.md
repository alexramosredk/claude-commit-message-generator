# Prompt para Claude Code — Claude Commit Message Generator

Crea una extensión para VS Code llamada "Claude Commit Message Generator" que añade un botón en el panel de Source Control para generar automáticamente mensajes de commit usando la API de Claude.

---

## Requisitos funcionales

1. **Botón en Source Control**: Añadir un botón con icono en el título del panel de Source Control (junto al área de mensaje de commit) que diga "Generate Commit Message with Claude".

2. **Obtener diff de archivos staged**: Al pulsar el botón, la extensión debe:
   - Ejecutar `git diff --staged` para obtener el diff completo de los archivos en staging
   - Si no hay archivos staged, mostrar un mensaje de aviso al usuario

3. **Generar mensaje con Claude**: Usar el API de extensión de Claude Code (`claude-code` extension) para generar el mensaje. La integración debe:
   - Primero intentar usar la API de extensión de Claude Code si está instalada en VS Code
   - Como fallback, usar llamadas directas al CLI de `claude` si está disponible en el PATH
   - El prompt a enviar a Claude debe ser:

     ```
     Analyze this git diff and generate a concise, professional commit message following
     the Conventional Commits specification (https://www.conventionalcommits.org/).

     Rules:
     - First line: type(scope): short description (max 72 chars)
     - Types: feat, fix, docs, style, refactor, perf, test, chore, ci, build
     - Add a blank line followed by a bullet-point body if the changes are complex
     - Be specific and descriptive about WHAT changed and WHY
     - Write in imperative mood ("add feature" not "added feature")
     - Do not include any explanation outside the commit message itself

     Git diff:
     {DIFF_CONTENT}
     ```

4. **Insertar el mensaje**: El mensaje generado debe insertarse automáticamente en el campo de texto de mensaje del Source Control de VS Code (`scm/inputBox`).

5. **UX**:
   - Mostrar un indicador de progreso (spinner) mientras se genera el mensaje
   - Si hay error, mostrar mensaje descriptivo con `vscode.window.showErrorMessage`
   - Si no hay Claude Code instalado, mostrar mensaje informativo con opción de instalar

---

## Estructura del proyecto a generar

```
claude-commit-generator/
├── package.json
├── tsconfig.json
├── .vscodeignore
├── README.md
└── src/
    └── extension.ts
```

---

## package.json debe incluir

- `name`: `claude-commit-generator`
- `displayName`: `Claude Commit Message Generator`
- `publisher`: `local-dev`
- `engines.vscode`: `^1.85.0`
- `activationEvents`: `["onCommand:claude-commit.generate"]`
- `contributes.commands`: comando `claude-commit.generate` con title `✨ Generate Commit Message` e icono `$(sparkle)`
- `contributes.menus` con entrada en `scm/title` visible cuando `scmProvider == git`
- Dependencias de desarrollo: `@types/vscode`, `typescript`, `@vscode/vsce`
- Script `compile`: `tsc -p ./`
- Script `package`: `vsce package`

---

## extension.ts — Lógica principal

Implementar con TypeScript:

```typescript
// Intentar obtener la extensión de Claude Code
const claudeExt = vscode.extensions.getExtension('anthropic.claude-code')
               || vscode.extensions.getExtension('Anthropic.claude-code');

// Si está disponible, usar su API exportada
// Si no, usar child_process.exec('claude ...') como fallback
// Capturar stdout como el mensaje generado
```

La función de generación debe:

1. Obtener el workspace folder activo
2. Ejecutar `git diff --staged` con `child_process.execSync`
3. Si el diff está vacío, lanzar error: `"No staged files found. Please use 'git add' first."`
4. Construir el prompt con el diff
5. Llamar a Claude (via extensión o CLI)
6. Parsear la respuesta y limpiarla (quitar markdown code blocks si los hay)
7. Asignarla a `vscode.scm.inputBox.value` o buscar el inputBox del git SCM

---

## Instrucciones finales

- Generar todos los archivos listos para compilar
- Incluir en `README.md` instrucciones de instalación:
  ```bash
  npm install
  npm run compile
  vsce package
  ```
  E instalar el `.vsix` generado desde VS Code: `Extensions > ... > Install from VSIX`
- El código debe compilar sin errores con `tsc`
- Usar `vscode.window.withProgress` para mostrar progreso durante la generación
- Manejar todos los errores con mensajes amigables en español
