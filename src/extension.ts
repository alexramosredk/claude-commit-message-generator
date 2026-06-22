import * as vscode from 'vscode';
import { execSync, exec } from 'child_process';

const COMMIT_PROMPT = `Analyze this git diff and generate a concise, professional commit message following
the Conventional Commits specification (https://www.conventionalcommits.org/).

Rules:
- First line: type(scope): short description (max 72 chars)
- Types: feat, fix, docs, style, refactor, perf, test, chore, ci, build
- Add a blank line followed by a bullet-point body if the changes are complex
- Be specific and descriptive about WHAT changed and WHY
- Write in imperative mood ("add feature" not "added feature")
- Do not include any explanation outside the commit message itself

Git diff:
{DIFF_CONTENT}`;

export function activate(context: vscode.ExtensionContext) {
    const disposable = vscode.commands.registerCommand('claude-commit.generate', async () => {
        await generateCommitMessage();
    });

    context.subscriptions.push(disposable);
}

async function generateCommitMessage(): Promise<void> {
    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.SourceControl,
            title: 'Generando mensaje de commit con Claude...',
            cancellable: false
        },
        async () => {
            try {
                const { diff, repository } = getStagedDiffAndRepo();
                const prompt = COMMIT_PROMPT.replace('{DIFF_CONTENT}', diff);
                const message = await callClaude(prompt);
                const clean = cleanMessage(message);
                setCommitMessage(clean, repository);
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                vscode.window.showErrorMessage(`Claude Commit Generator: ${msg}`);
            }
        }
    );
}

function getStagedDiffAndRepo(): { diff: string; repository?: any } {
    const gitExtension = vscode.extensions.getExtension('vscode.git');

    // Iterate all known repos to find the one with staged changes
    if (gitExtension?.isActive) {
        const git = gitExtension.exports.getAPI(1);
        if (git && git.repositories.length > 0) {
            for (const repo of git.repositories) {
                const repoPath = repo.rootUri.fsPath;
                try {
                    const diff = execSync('git diff --staged', {
                        cwd: repoPath,
                        encoding: 'utf8',
                        maxBuffer: 1024 * 1024 * 10
                    });
                    if (diff && diff.trim().length > 0) {
                        return { diff, repository: repo };
                    }
                } catch {
                    // Repo doesn't have staged changes or isn't a git repo
                }
            }
            throw new Error('No hay archivos en staging en ningún repositorio. Por favor usa \'git add\' primero.');
        }
    }

    // Fallback: use first workspace folder
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
        throw new Error('No hay ninguna carpeta de trabajo abierta.');
    }
    const cwd = workspaceFolder.uri.fsPath;
    try {
        const diff = execSync('git diff --staged', { cwd, encoding: 'utf8', maxBuffer: 1024 * 1024 * 10 });
        if (!diff || diff.trim().length === 0) {
            throw new Error('No hay archivos en staging. Por favor usa \'git add\' primero.');
        }
        return { diff };
    } catch (err) {
        if (err instanceof Error && err.message.includes('staging')) {
            throw err;
        }
        throw new Error('No se pudo ejecutar git diff. Asegúrate de que git está instalado y estás en un repositorio git.');
    }
}

async function callClaude(prompt: string): Promise<string> {
    // Try Claude Code extension API first
    const claudeExt = vscode.extensions.getExtension('anthropic.claude-code')
                   || vscode.extensions.getExtension('Anthropic.claude-code');

    if (claudeExt) {
        try {
            if (!claudeExt.isActive) {
                await claudeExt.activate();
            }
            const api = claudeExt.exports;
            if (api && typeof api.generateText === 'function') {
                return await api.generateText(prompt);
            }
        } catch {
            // Fall through to CLI
        }
    }

    // Fallback: use claude CLI
    return callClaudeCLI(prompt);
}

function callClaudeCLI(prompt: string): Promise<string> {
    return new Promise((resolve, reject) => {
        // Check claude is available
        try {
            execSync('which claude', { encoding: 'utf8' });
        } catch {
            reject(new Error(
                'Claude Code no está instalado. Instala la extensión "Claude Code" desde el Marketplace de VS Code ' +
                'o el CLI desde https://claude.ai/download'
            ));
            return;
        }

        // Write prompt to a temp file to avoid shell escaping issues
        const { writeFileSync, unlinkSync, mkdtempSync } = require('fs');
        const { join } = require('path');
        const { tmpdir } = require('os');

        const tmpDir = mkdtempSync(join(tmpdir(), 'claude-commit-'));
        const promptFile = join(tmpDir, 'prompt.txt');

        try {
            writeFileSync(promptFile, prompt, 'utf8');
        } catch {
            reject(new Error('No se pudo crear el archivo temporal para el prompt.'));
            return;
        }

        exec(
            `claude --print < "${promptFile}"`,
            { maxBuffer: 1024 * 1024 * 5, timeout: 60000 },
            (error, stdout, stderr) => {
                try { unlinkSync(promptFile); } catch { /* ignore */ }
                try { require('fs').rmdirSync(tmpDir); } catch { /* ignore */ }

                if (error) {
                    if (stderr && stderr.includes('not found')) {
                        reject(new Error(
                            'Claude CLI no encontrado en el PATH. Instala Claude Code desde https://claude.ai/download'
                        ));
                    } else {
                        reject(new Error(`Error al llamar a Claude CLI: ${stderr || error.message}`));
                    }
                    return;
                }

                resolve(stdout);
            }
        );
    });
}

function cleanMessage(raw: string): string {
    // Remove markdown code fences if present
    let cleaned = raw.trim();
    cleaned = cleaned.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '');
    return cleaned.trim();
}

function setCommitMessage(message: string, repository?: any): void {
    // Use the repository that has staged changes if we already found it
    if (repository) {
        repository.inputBox.value = message;
        return;
    }

    // Fallback: use first repository
    const gitExtension = vscode.extensions.getExtension('vscode.git');
    if (gitExtension?.isActive) {
        const git = gitExtension.exports.getAPI(1);
        if (git && git.repositories.length > 0) {
            git.repositories[0].inputBox.value = message;
            return;
        }
    }

    // Last resort: generic SCM input box
    if (vscode.scm.inputBox) {
        vscode.scm.inputBox.value = message;
    }
}

export function deactivate() {}
