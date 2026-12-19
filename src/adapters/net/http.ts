import { invoke } from '@tauri-apps/api/core';
import { AbortedError } from '../../core/ports';
import { isTauriRuntime } from '../env';

export interface HttpRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  /** Base64-encoded binary body, for example multipart audio uploads. */
  bodyBase64?: string;
  timeoutMs?: number;
}

export interface HttpResponse {
  status: number;
  body: string;
}

/**
 * Desktop requests go through the Rust shell so there is no CORS.
 * The browser fallback exists only for UI development in `bun run dev`.
 */
export async function httpRequest(request: HttpRequest): Promise<HttpResponse> {
  if (isTauriRuntime()) {
    return invoke<HttpResponse>('http_request', { request });
  }

  const controller = new AbortController();
  const timeoutId =
    request.timeoutMs !== undefined
      ? setTimeout(() => controller.abort(), request.timeoutMs)
      : undefined;

  try {
    let body: BodyInit | undefined = request.body;
    if (request.bodyBase64 !== undefined) {
      const binary = atob(request.bodyBase64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      body = bytes;
    }

    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body,
      signal: controller.signal,
    });
    return { status: response.status, body: await response.text() };
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

/** Let the UI cancel while a native request is still finishing in the background. */
export function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new AbortedError());
  }

  return new Promise<T>((resolve, reject) => {
    function handleAbort() {
      reject(new AbortedError());
    }

    signal.addEventListener('abort', handleAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort);
        if (signal.aborted) reject(new AbortedError());
        else resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      },
    );
  });
}
