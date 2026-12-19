# Changelog

All notable changes to YapCompiler are recorded here. This project follows
[Semantic Versioning](https://semver.org).

## [0.1.0] — unreleased

### Added

- Tauri 2 desktop shell with React, Vite, and Tailwind UI.
- Seven-stage compiler pipeline with a Zod-validated IR as the single source of truth.
- Basic mode: deterministic rule-based classification, extraction, templates, and rendering.
- Local mode through Ollama and BYOK mode for OpenAI-compatible, Anthropic, and Gemini providers.
- Structured model output with one repair retry, error panel with raw text, and explicit
  "Compile in basic mode" fallback.
- Onboarding with silent detection, Basic, Local AI, and BYOK setup cards.
- Clarification: up to 3 questions, recompile with answers, diff view, and "Compile anyway"
  that records unanswered questions as flagged assumptions.
- Export targets: Markdown, Claude Code, Codex, Swarm, and raw JSON, with an ~800 token budget.
- Repo context: pick a local folder and its summary is added to AI prompts. Basic mode stays
  deterministic.
- Delete specs from history, with an inline confirm.
- OpenRouter free-model hint with a one-click `openrouter/free` model fill.
- In-app output editing saved with `user_edited`.
- SQLite history with JSON export, import merge, and a storage warning with manual prune at 500
  specs.
- Eval harness with 100 cases, a basic gate, a replay gate, and a transcript recorder.
- Dark, editor-style UI theme.

### Notes

- Voice input code exists (local Vosk or Whisper), but the button is hidden until the microphone
  flow is reworked.
