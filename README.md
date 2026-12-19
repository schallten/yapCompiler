# YapCompiler

**Stop prompt engineering. Start yapping.**

YapCompiler is a free, local-first desktop app that turns messy human intent into executable
engineering specifications for AI coding agents.

- **Free** — no subscription. There is no hosted AI and nothing to pay for.
- **Local-first** — basic mode works offline with no model at all.
- **BYOK** — bring your own API key for cloud models, or run a local model with Ollama.
- **No account** — no sign-up, no login, no telemetry.

## Three modes, one pipeline

| Mode | Needs | Cost | Output |
|---|---|---|---|
| **Basic** (default) | nothing | $0 | deterministic template spec |
| **Local** | Ollama running | $0 | model quality, private |
| **BYOK** | your API key | your tokens | model quality, best models |

```
yap → classify · extract · decompose · derive → IR → validate → render
```

Model text never touches the output directly. It fills a Zod-validated schema. Everything after
extraction is pure and deterministic. Basic mode is byte-identical for the same input.

## Features

- **Basic mode with zero setup** — first launch compiles right away, badged `Basic`.
- **Recompile with AI** — upgrade a basic spec in one click once a model is connected.
- **Clarification** — up to 3 questions. Answer, recompile, and see a diff of what changed.
- **"Compile anyway"** — unanswered questions become flagged assumptions.
- **Exports** — Markdown, Claude Code task brief, Codex `AGENTS.md`, a Swarm task brief, and raw
  JSON.
- **Repo context** — pick a local folder once. A short summary of it is added to AI prompts so
  the spec matches your codebase. Basic mode stays deterministic.
- **Length budget** — about 800 tokens per export. Risks drop first, then assumptions, then task
  prose. Constraints and acceptance criteria never drop.
- **Editable output** — edit in the app before you copy it.
- **History** — SQLite on your disk, with delete, JSON export, and import.
- **Providers** — Ollama, OpenAI, OpenRouter, Anthropic, Gemini, and any OpenAI-compatible URL.
  OpenRouter has a one-click `openrouter/free` model suggestion.

## Download

Prebuilt installers are attached to the [Releases](https://github.com/schallten/yapCompiler/releases)
page when available. On Linux, use the `.deb`, `.rpm`, or AppImage. If there is no build for your
system, build from source below.

## Develop

Requirements: [Bun](https://bun.sh), Rust and the Tauri 2 system dependencies.

```bash
bun install
bun run dev          # UI in a browser (dev only)
bun run typecheck
bun test
bun run app:dev      # full desktop app
bun run app:build    # all installers for this OS
```

Linux system packages for Tauri 2 (Debian/Ubuntu names; adjust for your distro):

```bash
libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

## Eval gates

```bash
bun run eval:basic   # basic_ok cases in rule mode: no key, no network
bun run eval        # all 100 cases; requires_ai cases replay committed transcripts
bun run eval:record -- --provider ollama --model llama3.1:8b   # re-record transcripts
```

The replay gate fails when a transcript's `prompt_version` does not match the current prompts.

## Privacy

Everything stays on this device. The only network calls are the model calls you configure, plus
the local Ollama probe on launch. Keys live in the OS keychain, never in SQLite, logs, or exports.
See [SECURITY.md](SECURITY.md).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and
[CHANGELOG.md](CHANGELOG.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
