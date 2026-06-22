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

```bash
npm install
npm run compile
npm run package
```

Instalar el `.vsix` generado desde VS Code:
`Extensions > ··· > Install from VSIX`

## Cómo funciona

1. Ejecuta `git diff --staged` para obtener los cambios en staging
2. Envía el diff a Claude con un prompt optimizado para Conventional Commits
3. Inserta el mensaje generado en el campo de commit de Source Control

La extensión intenta conectarse primero a la API de la extensión Claude Code. Si no está disponible, usa el CLI de `claude` como fallback.
