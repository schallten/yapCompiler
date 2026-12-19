# Security Policy

YapCompiler is a local-first desktop app. There is no server, no account system, and no
telemetry.

## Key threat model

- **Where keys live:** API keys are stored in the OS keychain (macOS Keychain, Windows Credential
  Manager, libsecret on Linux) through the `keyring` crate and one Rust command. Keys are never
  written to SQLite, logs, eval fixtures, or exported specs.
- **Where keys can leak:** provider error messages. All errors are scrubbed of `sk-…`, `AIza…`,
  and `Bearer …` tokens before display.
- **What the app sends:** only the requests you configure to your chosen provider (or to Ollama on
  `localhost:11434`). There is no endpoint we control.
- **Not in scope:** a compromised local machine, a malicious site running in the same webview, or
  a provider that misuses your key. We cannot protect against those.

The only code that makes network requests is `src-tauri/src/lib.rs` (`http_request`,
`ollama_probe`, `ollama_pull`). You can read it to verify this.

## Reporting a vulnerability

Open a private security advisory on GitHub for this repository, or contact the maintainer
directly. Please do not open a public issue for a security bug. Include the version, steps to
reproduce, and the impact.
