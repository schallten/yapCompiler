import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from './env';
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

export interface LocalVoiceStatus {
  available: boolean;
  binary?: string;
  model?: string;
  hint: string;
}

const VOSK_INSTALL_HINT =
  'Install free local voice: run "uv tool install vosk", then download the 40 MB model with "curl -LO https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip && unzip -q vosk-model-small-en-us-0.15.zip -d ~/.cache/vosk".';

/** Check whether the small local Vosk engine and a model are present. */
export async function getLocalVoiceStatus(): Promise<LocalVoiceStatus> {
  if (!isTauriRuntime()) {
    return { available: false, hint: VOSK_INSTALL_HINT };
  }
  try {
    const status = await invoke<LocalVoiceStatus>('vosk_status');
    return { ...status, hint: status.hint || VOSK_INSTALL_HINT };
  } catch {
    return { available: false, hint: VOSK_INSTALL_HINT };
  }
}

/** Decode a recording, mix to mono, resample to 16 kHz, and encode 16-bit PCM WAV. */
async function blobToWav16k(blob: Blob): Promise<Uint8Array> {
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) {
    throw new Error('Audio decoding is not available on this system.');
  }

  const context = new AudioCtor();
  let audioBuffer: AudioBuffer;
  try {
    const raw = await blob.arrayBuffer();
    audioBuffer = await context.decodeAudioData(raw.slice(0));
  } catch {
    throw new Error('Could not decode the recording. Try again.');
  } finally {
    void context.close?.();
  }

  const sourceRate = audioBuffer.sampleRate;
  const channels = audioBuffer.numberOfChannels;
  const sourceLength = audioBuffer.length;
  const targetRate = 16000;
  const targetLength = Math.max(1, Math.round((sourceLength / sourceRate) * targetRate));

  const mono = new Float32Array(sourceLength);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = audioBuffer.getChannelData(channel);
    for (let index = 0; index < sourceLength; index += 1) {
      mono[index] += data[index] / channels;
    }
  }

  const samples = new Int16Array(targetLength);
  const ratio = sourceLength / targetLength;
  for (let index = 0; index < targetLength; index += 1) {
    const start = Math.floor(index * ratio);
    const end = Math.max(start + 1, Math.floor((index + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let cursor = start; cursor < end && cursor < sourceLength; cursor += 1) {
      sum += mono[cursor];
      count += 1;
    }
    const value = count > 0 ? sum / count : 0;
    const clamped = Math.max(-1, Math.min(1, value));
    samples[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const wav = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(wav.buffer);
  const writeString = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index += 1) {
    view.setInt16(44 + index * 2, samples[index], true);
  }
  return wav;
}

/** Transcribe recorded audio on this machine with the small Vosk model. No key, no network. */
export async function transcribeWithLocalVoice(blob: Blob): Promise<string> {
  const wav = await blobToWav16k(blob);
  const text = await invoke<string>('vosk_transcribe', { wavBase64: bytesToBase64(wav) });
  return text.trim();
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
