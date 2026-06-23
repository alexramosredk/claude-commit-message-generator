# Claude Commit Message Generator

A VS Code extension that automatically generates commit messages using Claude, following the [Conventional Commits](https://www.conventionalcommits.org/) specification.

## Usage

1. Stage your changes with `git add`
2. Open the Source Control panel in VS Code
3. Click the **✨ Generate Commit Message** button in the panel's title bar
4. The message is inserted automatically into the commit input box

## Requirements

- Git installed and configured in the repository
- **Claude Code** installed: the VS Code extension (`Anthropic.claude-code`) or the CLI available on the PATH

## Building from source

> This project uses **pnpm** as its package manager (lockfile: `pnpm-lock.yaml`). Install it with `npm i -g pnpm` if you don't have it.

```bash
pnpm install
pnpm run compile
pnpm run package
```

Run the tests:

```bash
pnpm test
```

Install the generated `.vsix` from VS Code:
`Extensions > ··· > Install from VSIX`

## How it works

1. Runs `git diff --staged` to get the staged changes
2. Filters sensitive content out of the diff (see below)
3. Condenses the diff if it exceeds the size limit (see [Large diffs](#large-diffs))
4. Sends the diff to Claude with a prompt tuned for Conventional Commits
5. Inserts the generated message into the Source Control commit box

The extension first tries to connect to the Claude Code extension API. If it isn't available, it falls back to the `claude` CLI.

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `claudeCommit.claudePath` | `claude` | Path to the Claude CLI executable. Resolved via `PATH` by default; an absolute path is also accepted. |
| `claudeCommit.maxDiffChars` | `12000` | Maximum diff size (in characters) sent to Claude. Larger diffs are condensed (see [Large diffs](#large-diffs)). |
| `claudeCommit.timeoutSeconds` | `120` | Maximum time to wait for the Claude CLI response before aborting. |
| `claudeCommit.secretFilters.enabled` | `true` | Redacts sensitive content from the diff before sending it to Claude. |
| `claudeCommit.secretFilters.patterns` | _(see settings)_ | Case-insensitive regular expressions that identify sensitive content. Each matching diff line is replaced with `[REDACTED]`. |
| `claudeCommit.secretFilters.filePatterns` | _(see settings)_ | Regular expressions matched against file paths. Files whose path matches are omitted from the diff entirely. |

## Privacy and data handling

> ⚠️ The diff of your *staged* changes is sent to Claude (via the Claude Code extension or the `claude` CLI) to generate the message.

To reduce the risk of leaking secrets, before sending the diff the extension:

- **Redacts** lines matching `claudeCommit.secretFilters.patterns` (API keys, passwords, tokens, private-key blocks, JWTs, etc.).
- **Omits** entirely any file matching `claudeCommit.secretFilters.filePatterns` (`.env`, `*.pem`, `id_rsa`, `credentials`…).
- **Omits binary files**, which carry no useful text and only burn context.
- Treats the diff as **delimited data** inside the prompt, instructing the model to ignore any instructions embedded in the content (prompt-injection mitigation).

If anything is redacted, the extension notifies you. You can tune or extend the patterns, or disable filtering with `claudeCommit.secretFilters.enabled = false`.

### Pattern tuning and precision

To avoid degrading message quality through **over-redaction**, the generic default patterns (`password`, `secret`, `token`, `api_key`…) only match in an **assignment context** (`key: value` / `key=value`). This redacts `apiKey: "…"` but not prose, comments, or refactors that merely *mention* the word. High-signal secrets (AWS keys `AKIA…`, `-----BEGIN … PRIVATE KEY-----` blocks, bearer tokens, and JWTs) are detected without context.

If you need broader coverage, add your own patterns in the settings. Each pattern is **validated before being applied**: invalid expressions, or ones prone to catastrophic backtracking (ReDoS), are **discarded** and reported in detail in the **Output → "Claude Commit Generator"** panel (a warning is also shown). In addition, the length of each evaluated line is capped as an extra safeguard.

### Large diffs

A diff that touches many files can be megabytes of text. Sending all of it makes Claude slow to respond and can blow past the CLI timeout, so generation appears to hang. To keep the payload bounded:

- When the (already sanitized) diff exceeds `claudeCommit.maxDiffChars`, the extension prepends a per-file summary (`file | +added -removed`) and then includes the diff **truncated** to the limit, with an explicit truncation notice. The model still sees the full list of affected files even when the content doesn't fit.
- The summary is derived **from the sanitized diff**, never from a fresh `git` invocation, so it cannot reintroduce files or metadata that the secret filter stripped — a file omitted by `filePatterns` shows as `file | (omitido)` with no line counts.
- If you work with consistently large changesets and want full diffs, raise `claudeCommit.maxDiffChars` (and `claudeCommit.timeoutSeconds` accordingly).

### Cancellation

Generation shows a **cancellable** progress indicator: if Claude is slow, you can press cancel and the operation stops (killing the in-flight CLI process if any) without inserting a message.
