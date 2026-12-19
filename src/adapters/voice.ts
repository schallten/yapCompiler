import { httpRequest } from './net/http';
import { getByokPreset, type ByokConfig } from './providers/config';
import { getSecret, secretAccountForPreset } from './secrets';

export interface SpeechHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function hasSpeechRecognition(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function hasAudioRecording(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function speechErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was denied. Allow the microphone and try again.';
    case 'no-speech':
      return 'No speech was heard. Try again and speak clearly.';
    case 'audio-capture':
      return 'No microphone was found.';
    case 'network':
      return 'Speech recognition needs a network connection on this system.';
    default:
      return `Speech recognition stopped (${code ?? 'unknown error'}).`;
  }
}

/** Browser speech recognition: free and live, when the webview supports it. */
export function startSpeechRecognition(handlers: SpeechHandlers): { stop: () => void } | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;

  let finalText = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      const transcript = result[0]?.transcript ?? '';
      if (result.isFinal) {
        finalText += transcript;
      } else {
        interim += transcript;
      }
    }
    handlers.onFinal(finalText);
    handlers.onInterim(`${finalText}${interim}`);
  };

  recognition.onerror = (event) => {
    handlers.onError(speechErrorMessage(event.error));
  };

  recognition.onend = () => {
    handlers.onEnd();
  };

  try {
    recognition.start();
  } catch {
    handlers.onError('Speech recognition could not start.');
    handlers.onEnd();
    return null;
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // Already stopped.
      }
    },
  };
}

export interface ActiveRecording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

/** Record microphone audio with MediaRecorder. */
export async function startRecording(): Promise<ActiveRecording> {
  if (!hasAudioRecording()) {
    throw new Error('Audio recording is not available on this system.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const stopTracks = () => {
    for (const track of stream.getTracks()) track.stop();
  };

  await new Promise<void>((resolve) => {
    recorder.onstart = () => resolve();
    recorder.start();
  });

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => {
          stopTracks();
          reject(new Error('Recording failed.'));
        };
        recorder.onstop = () => {
          stopTracks();
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        };
        recorder.stop();
      }),
    cancel: () => {
      try {
        recorder.stop();
      } catch {
        // Recorder already stopped.
      }
      stopTracks();
    },
  };
}

export interface WhisperConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** Whisper transcription uses an OpenAI or Custom OpenAI-compatible BYOK key. */
export async function resolveWhisperConfig(byok?: ByokConfig): Promise<WhisperConfig | null> {
  if (!byok) return null;
  if (byok.presetKey !== 'openai' && byok.presetKey !== 'custom') return null;

  const preset = getByokPreset(byok.presetKey);
  const baseUrl = (byok.baseUrl.trim() || preset.defaultBaseUrl).replace(/\/+$/, '');
  if (!baseUrl) return null;

  const apiKey = await getSecret(secretAccountForPreset(byok.presetKey));
  if (!apiKey) return null;

  return { baseUrl, model: 'whisper-1', apiKey };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function scrub(message: string, apiKey: string): string {
  return message.split(apiKey).join('***').replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-***');
}

/** Send recorded audio to an OpenAI-compatible /audio/transcriptions endpoint. */
export async function transcribeWithWhisper(blob: Blob, config: WhisperConfig): Promise<string> {
  const boundary = `----yapcompiler${Date.now().toString(36)}`;
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="model"\r\n\r\n' +
      `${config.model}\r\n` +
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="file"; filename="speech.webm"\r\n' +
      `Content-Type: ${blob.type || 'audio/webm'}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const fileBytes = new Uint8Array(await blob.arrayBuffer());
  const body = new Uint8Array(head.length + fileBytes.length + tail.length);
  body.set(head, 0);
  body.set(fileBytes, head.length);
  body.set(tail, head.length + fileBytes.length);

  let response;
  try {
    response = await httpRequest({
      method: 'POST',
      url: `${config.baseUrl}/audio/transcriptions`,
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        Authorization: `Bearer ${config.apiKey}`,
      },
      bodyBase64: bytesToBase64(body),
      timeoutMs: 120_000,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Transcription request failed: ${scrub(message, config.apiKey)}`);
  }

  if (response.status < 200 || response.status >= 300) {
    let detail = response.body;
    try {
      const parsed = JSON.parse(response.body) as { error?: { message?: string } };
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // Keep the raw body.
    }
    throw new Error(
      `Transcription failed (${response.status}): ${scrub(detail.slice(0, 240), config.apiKey)}`,
    );
  }

  let text = '';
  try {
    const parsed = JSON.parse(response.body) as { text?: unknown };
    if (typeof parsed.text === 'string') text = parsed.text;
  } catch {
    throw new Error('Transcription returned an unexpected response.');
  }

  return text.trim();
}
