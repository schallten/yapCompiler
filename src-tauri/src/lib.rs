use std::collections::HashMap;
use std::time::Duration;

use base64::Engine;

use serde::{Deserialize, Serialize};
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
            write_text_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running YapCompiler");
}
