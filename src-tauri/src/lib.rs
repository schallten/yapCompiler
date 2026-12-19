use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use base64::Engine;

use serde::{Deserialize, Serialize};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::Emitter;
use tauri_plugin_sql::{Migration, MigrationKind};

const KEYCHAIN_SERVICE: &str = "yapcompiler";
const OLLAMA_URL: &str = "http://localhost:11434";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HttpRequest {
    method: String,
    url: String,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    body_base64: Option<String>,
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
struct HttpResponse {
    status: u16,
    body: String,
}

/// The only place in the app that makes network requests.
#[tauri::command]
async fn http_request(request: HttpRequest) -> Result<HttpResponse, String> {
    let method = reqwest::Method::from_bytes(request.method.as_bytes())
        .map_err(|error| error.to_string())?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(request.timeout_ms.unwrap_or(30_000)))
        .build()
        .map_err(|error| error.to_string())?;

    let mut builder = client.request(method, &request.url);
    if let Some(headers) = request.headers {
        for (name, value) in headers {
            builder = builder.header(&name, value);
        }
    }
    if let Some(body_base64) = request.body_base64 {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(body_base64.as_bytes())
            .map_err(|error| format!("Invalid base64 request body: {error}"))?;
        builder = builder.body(bytes);
    } else if let Some(body) = request.body {
        builder = builder.body(body);
    }

    let response = builder.send().await.map_err(|error| error.to_string())?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|error| error.to_string())?;
    Ok(HttpResponse { status, body })
}

fn keychain_entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, account).map_err(|error| error.to_string())
}

/// The OS keychain can fail briefly while it starts or unlocks (for example a D-Bus
/// secret service that just came up), so retry twice before reporting an error.
fn keychain_retry<T>(mut operation: impl FnMut() -> Result<T, keyring::Error>) -> Result<T, keyring::Error> {
    let mut last_error = keyring::Error::NoEntry;
    for attempt in 0..3 {
        match operation() {
            Ok(value) => return Ok(value),
            Err(keyring::Error::NoEntry) => return Err(keyring::Error::NoEntry),
            Err(error) => {
                last_error = error;
                if attempt < 2 {
                    std::thread::sleep(Duration::from_millis(200));
                }
            }
        }
    }
    Err(last_error)
}

#[tauri::command]
fn secret_get(account: String) -> Result<Option<String>, String> {
    let entry = keychain_entry(&account)?;
    match keychain_retry(|| entry.get_password()) {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
fn secret_set(account: String, secret: String) -> Result<(), String> {
    let entry = keychain_entry(&account)?;
    keychain_retry(|| entry.set_password(&secret)).map_err(|error| error.to_string())
}

#[tauri::command]
fn secret_delete(account: String) -> Result<(), String> {
    let entry = keychain_entry(&account)?;
    match keychain_retry(|| entry.delete_credential()) {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

#[derive(Serialize)]
struct OllamaProbeResponse {
    running: bool,
    models: Vec<String>,
}

#[tauri::command]
async fn ollama_probe() -> Result<OllamaProbeResponse, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(800))
        .build()
        .map_err(|error| error.to_string())?;

    let response = match client.get(format!("{OLLAMA_URL}/api/tags")).send().await {
        Ok(response) if response.status().is_success() => response,
        _ => {
            return Ok(OllamaProbeResponse {
                running: false,
                models: Vec::new(),
            })
        }
    };

    let value: serde_json::Value = response.json().await.map_err(|error| error.to_string())?;
    let mut models = Vec::new();
    if let Some(items) = value.get("models").and_then(|items| items.as_array()) {
        for item in items {
            if let Some(name) = item.get("name").and_then(|name| name.as_str()) {
                models.push(name.to_string());
            }
        }
    }

    Ok(OllamaProbeResponse {
        running: true,
        models,
    })
}

#[tauri::command]
async fn ollama_pull(app: tauri::AppHandle, model: String) -> Result<(), String> {
    let client = reqwest::Client::new();
    let mut response = client
        .post(format!("{OLLAMA_URL}/api/pull"))
        .json(&serde_json::json!({ "name": model, "stream": true }))
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("Ollama pull failed ({status}): {body}"));
    }

    let mut buffer = String::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(index) = buffer.find('\n') {
            let line = buffer[..index].trim().to_string();
            buffer.drain(..=index);
            if !line.is_empty() {
                let _ = app.emit("ollama-pull-progress", line);
            }
        }
    }
    if !buffer.trim().is_empty() {
        let _ = app.emit("ollama-pull-progress", buffer.trim().to_string());
    }

    Ok(())
}

#[derive(Serialize)]
struct VoskStatus {
    available: bool,
    binary: Option<String>,
    model: Option<String>,
    hint: String,
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

fn find_in_path(name: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    std::env::split_paths(&paths)
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

fn find_vosk_binary() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("YAP_VOSK_BIN") {
        let path = PathBuf::from(explicit);
        if path.is_file() {
            return Some(path);
        }
    }
    if let Some(found) = find_in_path("vosk-transcriber") {
        return Some(found);
    }
    let home = home_dir()?;
    [
        home.join(".local/bin/vosk-transcriber"),
        home.join(".local/share/uv/tools/vosk/bin/vosk-transcriber"),
        home.join(".config/uv/tools/vosk/bin/vosk-transcriber"),
        home.join(".local/share/pipx/venvs/vosk/bin/vosk-transcriber"),
    ]
    .into_iter()
    .find(|path| path.is_file())
}

fn find_vosk_model() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("YAP_VOSK_MODEL") {
        let path = PathBuf::from(explicit);
        if path.is_dir() {
            return Some(path);
        }
    }
    let home = home_dir()?;
    let preferred = home.join(".cache/vosk/vosk-model-small-en-us-0.15");
    if preferred.is_dir() {
        return Some(preferred);
    }
    for root in [home.join(".cache/vosk"), home.join(".local/share/vosk"), home.clone()] {
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        let mut dirs: Vec<PathBuf> = entries
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.path())
            .filter(|path| {
                path.is_dir()
                    && path
                        .file_name()
                        .and_then(|name| name.to_str())
                        .map(|name| name.starts_with("vosk-model"))
                        .unwrap_or(false)
            })
            .collect();
        dirs.sort();
        let preferred_small = dirs
            .iter()
            .find(|path| path.to_string_lossy().contains("small-en"))
            .cloned();
        if let Some(found) = preferred_small.or_else(|| dirs.into_iter().next()) {
            return Some(found);
        }
    }
    None
}

#[tauri::command]
fn vosk_status() -> VoskStatus {
    let binary = find_vosk_binary();
    let model = find_vosk_model();
    let available = binary.is_some() && model.is_some();
    let mut missing: Vec<String> = Vec::new();
    if binary.is_none() {
        missing.push("Install the small Vosk engine: uv tool install vosk".to_string());
    }
    if model.is_none() {
        missing.push(
            "Download the 40 MB model: curl -LO https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip && unzip -q vosk-model-small-en-us-0.15.zip -d ~/.cache/vosk"
                .to_string(),
        );
    }
    VoskStatus {
        available,
        binary: binary.map(|path| path.to_string_lossy().to_string()),
        model: model.map(|path| path.to_string_lossy().to_string()),
        hint: if available {
            "Free local voice is ready.".to_string()
        } else {
            missing.join(". ")
        },
    }
}

#[tauri::command]
fn vosk_transcribe(wav_base64: String) -> Result<String, String> {
    let binary = find_vosk_binary()
        .ok_or_else(|| "Vosk is not installed. Run: uv tool install vosk".to_string())?;
    let model = find_vosk_model().ok_or_else(|| {
        "No Vosk model found. Download vosk-model-small-en-us-0.15 into ~/.cache/vosk".to_string()
    })?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(wav_base64.as_bytes())
        .map_err(|error| format!("Invalid audio data: {error}"))?;

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let wav_path =
        std::env::temp_dir().join(format!("yapcompiler-{}-{stamp}.wav", std::process::id()));
    let out_path =
        std::env::temp_dir().join(format!("yapcompiler-{}-{stamp}.txt", std::process::id()));
    std::fs::write(&wav_path, &bytes).map_err(|error| error.to_string())?;

    let output = Command::new(&binary)
        .arg("-m")
        .arg(&model)
        .arg("-i")
        .arg(&wav_path)
        .arg("-o")
        .arg(&out_path)
        .output();
    let _ = std::fs::remove_file(&wav_path);

    let output = output.map_err(|error| format!("Could not run vosk-transcriber: {error}"))?;
    if !output.status.success() {
        let _ = std::fs::remove_file(&out_path);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let detail: String = stderr.trim().chars().take(240).collect();
        return Err(format!("Vosk transcription failed: {detail}"));
    }

    let text = std::fs::read_to_string(&out_path)
        .unwrap_or_else(|_| String::from_utf8_lossy(&output.stdout).to_string());
    let _ = std::fs::remove_file(&out_path);
    Ok(text.trim().to_string())
}

const REPO_SKIP: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    ".git",
    ".next",
    "build",
    "vendor",
    "__pycache__",
    ".venv",
    "venv",
    ".cache",
];

fn collect_repo_files(dir: &Path, root: &Path, depth: usize, max_depth: usize, out: &mut Vec<String>) {
    if depth > max_depth || out.len() >= 80 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .collect();
    paths.sort();
    for path in paths {
        if out.len() >= 80 {
            break;
        }
        let name = path.file_name().and_then(|name| name.to_str()).unwrap_or("");
        if name.starts_with('.') || REPO_SKIP.contains(&name) {
            continue;
        }
        if path.is_dir() {
            collect_repo_files(&path, root, depth + 1, max_depth, out);
        } else {
            let relative = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .to_string();
            out.push(relative);
        }
    }
}

/// Read a short, local summary of a project folder for grounding specs in real paths.
#[tauri::command]
fn read_repo_context(path: String) -> Result<String, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err("That path is not a folder.".to_string());
    }

    let mut lines: Vec<String> = Vec::new();
    let folder_name = root
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("project");
    lines.push(format!("Project folder: {folder_name}"));

    if let Ok(entries) = std::fs::read_dir(&root) {
        let mut names: Vec<String> = entries
            .filter_map(|entry| entry.ok())
            .filter_map(|entry| {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') && name != ".github" {
                    return None;
                }
                if REPO_SKIP.contains(&name.as_str()) {
                    return None;
                }
                let suffix = if entry.path().is_dir() { "/" } else { "" };
                Some(format!("{name}{suffix}"))
            })
            .collect();
        names.sort();
        names.truncate(60);
        lines.push(format!("Top level: {}", names.join(", ")));
    }

    for subtree in ["src", "app", "lib", "packages", "crates"] {
        let dir = root.join(subtree);
        if !dir.is_dir() {
            continue;
        }
        let mut files: Vec<String> = Vec::new();
        collect_repo_files(&dir, &root, 0, 2, &mut files);
        files.truncate(80);
        if !files.is_empty() {
            lines.push(format!("{subtree}/ files: {}", files.join(", ")));
        }
    }

    for manifest in [
        "package.json",
        "Cargo.toml",
        "pyproject.toml",
        "go.mod",
        "requirements.txt",
        "README.md",
    ] {
        let file = root.join(manifest);
        if let Ok(contents) = std::fs::read_to_string(&file) {
            let trimmed: String = contents.chars().take(1200).collect();
            lines.push(format!("--- {manifest} (truncated) ---\n{}", trimmed.trim()));
        }
    }

    let mut summary = lines.join("\n");
    if summary.chars().count() > 6000 {
        summary = summary.chars().take(6000).collect();
        summary.push_str("\n…");
    }
    Ok(summary)
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_specs_and_settings",
            sql: include_str!("../migrations/0001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "add_clarifications",
            sql: include_str!("../migrations/0002_clarifications.sql"),
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        // Allow the microphone for voice input. WebKitGTK on Linux denies every request by default.
        .on_permission_request(|_webview, kind| match kind {
            PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            #[cfg(target_os = "linux")]
            {
                use tauri::Manager;
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.with_webview(|webview| {
                        use webkit2gtk::{SettingsExt, WebViewExt};
                        let view = webview.inner();
                        if let Some(settings) = WebViewExt::settings(&view) {
                            settings.set_enable_media_stream(true);
                            settings.set_enable_mediasource(true);
                        }
                    });
                }
            }
            let _ = app;
            Ok(())
        })
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:yapcompiler.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            http_request,
            secret_get,
            secret_set,
            secret_delete,
            ollama_probe,
            ollama_pull,
            read_text_file,
            write_text_file,
            vosk_status,
            vosk_transcribe,
            read_repo_context
        ])
        .run(tauri::generate_context!())
        .expect("error while running YapCompiler");
}
