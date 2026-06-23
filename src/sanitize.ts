// Pure, dependency-free diff-sanitization logic.
//
// This module is intentionally free of any `vscode` import so it can be unit
// tested with plain Node (see src/test/sanitize.test.ts). The extension wires
// it to configuration and the Output channel in extension.ts.

/**
 * Default content patterns (case-insensitive) used to redact secrets from a diff.
 *
 * The generic credential words only match in an assignment context
 * (`key: value` / `key = value`) to avoid over-redacting prose, comments or
 * refactors that merely mention the word. High-signal tokens (AWS keys, private
 * key blocks, bearer tokens, JWTs) are matched context-free.
 */
export const DEFAULT_CONTENT_PATTERNS: string[] = [
    '(api[_-]?key|secret|passwd|password|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|token)["\']?\\s*[:=]\\s*\\S',
    'bearer\\s+[A-Za-z0-9._-]{8,}',
    'AKIA[0-9A-Z]{16}',
    '-----BEGIN [A-Z ]*PRIVATE KEY-----',
    'eyJ[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}'
];

/** Default file-path patterns (case-insensitive) for files dropped entirely. */
export const DEFAULT_FILE_PATTERNS: string[] = [
    '\\.env($|\\.)',
    '\\.pem$',
    '\\.key$',
    '\\.p12$',
    '\\.pfx$',
    '\\.keystore$',
    'id_rsa',
    'id_dsa',
    'id_ecdsa',
    'id_ed25519',
    '\\.pgpass',
    'credentials'
];

/** Cap on how much of a single line is tested against patterns (defense-in-depth). */
export const MAX_TEST_LEN = 10000;

export interface PatternDiagnostic {
    pattern: string;
    level: 'error' | 'warning';
    message: string;
}

export interface CompileResult {
    compiled: RegExp[];
    diagnostics: PatternDiagnostic[];
}

export interface FilterResult {
    sanitized: string;
    redactions: number;
}

/**
 * Best-effort heuristic to flag regular expressions prone to catastrophic
 * backtracking (ReDoS): a group containing an unbounded quantifier that is
 * itself quantified, e.g. `(a+)+`, `(a*)*`, `(\d+)*`, `([a-z]+){2,}`.
 *
 * It is intentionally conservative; the hard guarantee against runaway matching
 * is that flagged patterns are skipped and inputs are length-capped at call time.
 */
export function looksCatastrophic(source: string): boolean {
    const nestedQuant = /\([^()]*[*+][^()]*\)\s*(?:[*+]|\{\d+,?\d*\})/;
    return nestedQuant.test(source);
}

/**
 * Compiles raw pattern strings into case-insensitive RegExps.
 *
 * Patterns that fail to parse, or that look prone to catastrophic backtracking,
 * are dropped and reported via `diagnostics` so the caller can surface them.
 */
export function compilePatterns(patterns: string[]): CompileResult {
    const compiled: RegExp[] = [];
    const diagnostics: PatternDiagnostic[] = [];

    for (const p of patterns) {
        if (looksCatastrophic(p)) {
            diagnostics.push({
                pattern: p,
                level: 'warning',
                message: 'patrón omitido por seguridad: posible backtracking catastrófico (ReDoS).'
            });
            continue;
        }
        try {
            compiled.push(new RegExp(p, 'i'));
        } catch (e) {
            diagnostics.push({
                pattern: p,
                level: 'error',
                message: `expresión regular inválida y omitida: ${e instanceof Error ? e.message : String(e)}`
            });
        }
    }

    return { compiled, diagnostics };
}

/**
 * Builds a compact `--stat`-like summary FROM AN ALREADY-SANITIZED diff.
 *
 * Security: this never reads from git again. It derives the file list and change
 * counts purely from the sanitized text, so files whose content was dropped by
 * `filterDiff` (secret/binary omissions) show as "omitido" with no line counts —
 * the summary can never leak more than the sanitized diff itself already reveals.
 */
export function summarizeDiff(sanitizedDiff: string): string {
    const blocks = sanitizedDiff.split(/(?=^diff --git )/m);
    const rows: string[] = [];

    for (const block of blocks) {
        if (!block.startsWith('diff --git')) {
            continue;
        }
        const header = block.split('\n', 1)[0];
        const pathMatch = header.match(/^diff --git a\/(.+?) b\/(.+)$/);
        const filePath = pathMatch ? pathMatch[2] : '?';

        // Content was stripped by the sanitizer: report it without counts.
        if (/^\[(contenido omitido|archivo binario omitido)/m.test(block)) {
            rows.push(`${filePath} | (omitido)`);
            continue;
        }

        let added = 0;
        let removed = 0;
        for (const line of block.split('\n')) {
            if (line.startsWith('+') && !line.startsWith('+++')) {
                added++;
            } else if (line.startsWith('-') && !line.startsWith('---')) {
                removed++;
            }
        }
        rows.push(`${filePath} | +${added} -${removed}`);
    }

    return rows.join('\n');
}

/** True if a per-file diff block represents a binary file. */
function isBinaryBlock(block: string): boolean {
    return /^Binary files .* differ$/m.test(block) || /^GIT binary patch$/m.test(block);
}

/**
 * Redacts sensitive content from a staged diff before it leaves the machine.
 *
 * - File sections whose path matches `filePatterns` are dropped entirely.
 * - Binary file sections are dropped (they carry no useful text and only burn
 *   context).
 * - Individual added/removed/context lines matching `contentPatterns` are
 *   replaced with a redaction marker.
 *
 * Returns the sanitized diff and the number of secret redactions performed
 * (binary omissions are not counted as secret redactions).
 */
export function filterDiff(diff: string, contentPatterns: RegExp[], filePatterns: RegExp[]): FilterResult {
    let redactions = 0;

    // Split into per-file blocks, keeping the "diff --git" header with each block.
    const blocks = diff.split(/(?=^diff --git )/m);
    const out: string[] = [];

    for (const block of blocks) {
        if (!block.startsWith('diff --git')) {
            // Any preamble before the first file header: pass through untouched.
            out.push(block);
            continue;
        }

        const header = block.split('\n', 1)[0];
        const pathMatch = header.match(/^diff --git a\/(.+?) b\/(.+)$/);
        const filePath = pathMatch ? pathMatch[2] : '';

        if (filePath && filePatterns.some(re => re.test(filePath))) {
            out.push(`${header}\n[contenido omitido por claudeCommit.secretFilters: ${filePath}]\n`);
            redactions++;
            continue;
        }

        if (isBinaryBlock(block)) {
            out.push(`${header}\n[archivo binario omitido: ${filePath || '?'}]\n`);
            continue;
        }

        if (contentPatterns.length === 0) {
            out.push(block);
            continue;
        }

        const lines = block.split('\n');
        const redactedLines = lines.map(line => {
            // Only inspect diff content lines (added/removed/context), never metadata.
            const prefix = line.charAt(0);
            if (prefix !== '+' && prefix !== '-' && prefix !== ' ') {
                return line;
            }
            // Skip the "--- a/..." / "+++ b/..." file headers so a sensitive-looking
            // filename doesn't get its header line redacted and garble the diff.
            if (line.startsWith('+++ ') || line.startsWith('--- ')) {
                return line;
            }
            const probe = line.length > MAX_TEST_LEN ? line.slice(0, MAX_TEST_LEN) : line;
            if (contentPatterns.some(re => re.test(probe))) {
                redactions++;
                return `${prefix} [REDACTED por claudeCommit.secretFilters]`;
            }
            return line;
        });
        out.push(redactedLines.join('\n'));
    }

    return { sanitized: out.join(''), redactions };
}
