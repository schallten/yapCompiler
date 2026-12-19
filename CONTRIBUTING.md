# Contributing

Thanks for helping improve YapCompiler.

## Ground rules

- **DCO sign-off, no CLA.** Sign off every commit with `git commit -s`. A CLA is friction that
  kills small projects.
- **The IR is the contract.** UI, storage, exports, and eval all speak the IR in `src/core/ir.ts`.
- **`src/core/` stays pure.** No Tauri, no DOM, no `fetch`. It must run under plain `bun test`.
- **The Rust side is a shell.** No business logic in `src-tauri/`.
- **New basic-mode rules need an eval case.** Add the failing case first, then the rule.
  `requires_ai` cases are not basic-mode bugs.

## Workflow

```bash
bun install
bun test
bun run typecheck
bun run eval:basic
bun run eval
```

If you change prompts or IR schemas, bump the version and re-record transcripts:

```bash
bun run eval:record -- --provider ollama --model llama3.1:8b
```

## Pull requests

- Keep changes focused.
- State what you changed and how you checked it.
- Changes to `src-tauri/` get extra review. Keep it under about 300 lines.
