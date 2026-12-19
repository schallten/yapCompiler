import { useEffect, useRef, useState } from 'react';
import type { ByokConfig } from '../../adapters/providers/config';
import {
  hasAudioRecording,
  hasSpeechRecognition,
  resolveWhisperConfig,
  startRecording,
  startSpeechRecognition,
  transcribeWithWhisper,
  type ActiveRecording,
  type WhisperConfig,
} from '../../adapters/voice';
import { cn } from '../lib/cn';
import { getErrorMessage } from '../lib/errors';
import { Button } from './ui/Button';

interface VoiceInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  byok?: ByokConfig;
}

type VoiceState = 'idle' | 'listening' | 'recording' | 'transcribing';

function joinText(base: string, addition: string): string {
  const trimmedBase = base.replace(/\s+$/, '');
  const trimmedAddition = addition.trim();
  if (!trimmedAddition) return trimmedBase ? `${trimmedBase} ` : base;
  if (!trimmedBase) return trimmedAddition;
  return `${trimmedBase} ${trimmedAddition}`;
}

/**
 * Voice input. Uses the webview's speech recognition when it exists.
 * Otherwise it records audio and transcribes it with the user's Whisper-capable key.
 */
export function VoiceInput({ value, onChange, disabled, byok }: VoiceInputProps) {
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const baseTextRef = useRef('');
  const recognizerRef = useRef<{ stop: () => void } | null>(null);
  const recordingRef = useRef<ActiveRecording | null>(null);
  const whisperRef = useRef<WhisperConfig | null>(null);
  const webSpeechAvailable = hasSpeechRecognition();

  useEffect(() => {
    return () => {
      recognizerRef.current?.stop();
      recordingRef.current?.cancel();
    };
  }, []);

  function startWebSpeech() {
    baseTextRef.current = value;
    const recognizer = startSpeechRecognition({
      onInterim: (text) => onChange(joinText(baseTextRef.current, text)),
      onFinal: (text) => onChange(joinText(baseTextRef.current, text)),
      onError: (message) => setError(message),
      onEnd: () => {
        recognizerRef.current = null;
        setState('idle');
      },
    });
    if (!recognizer) {
      setError('Speech recognition could not start.');
      return;
    }
    recognizerRef.current = recognizer;
    setState('listening');
  }

  async function startMicRecording() {
    if (!hasAudioRecording()) {
      setError(
        'Voice input is not available in this webview. Add an OpenAI-compatible API key in BYOK to use voice.',
      );
      return;
    }

    const config = await resolveWhisperConfig(byok);
    if (!config) {
      setError(
        'Voice on this system records audio and transcribes it with Whisper. Open the mode chip → BYOK, add an OpenAI or Custom (OpenAI-compatible) key, then try again.',
      );
      return;
    }

    whisperRef.current = config;
    try {
      recordingRef.current = await startRecording();
      setState('recording');
    } catch (caught) {
      setError(getErrorMessage(caught, 'Could not access the microphone.'));
    }
  }

  async function stopMicRecording() {
    const recording = recordingRef.current;
    const config = whisperRef.current;
    recordingRef.current = null;
    if (!recording || !config) return;

    setState('transcribing');
    try {
      const blob = await recording.stop();
      if (blob.size === 0) throw new Error('No audio was recorded.');
      const text = await transcribeWithWhisper(blob, config);
      if (text) onChange(joinText(value, text));
    } catch (caught) {
      setError(getErrorMessage(caught, 'Transcription failed.'));
    } finally {
      setState('idle');
    }
  }

  function handleClick() {
    setError(null);
    setHint(null);

    if (state === 'idle') {
      if (webSpeechAvailable) {
        startWebSpeech();
      } else {
        void startMicRecording();
      }
      return;
    }
    if (state === 'listening') {
      recognizerRef.current?.stop();
      return;
    }
    if (state === 'recording') {
      void stopMicRecording();
    }
  }

  const label =
    state === 'idle'
      ? 'Voice'
      : state === 'listening'
        ? 'Listening… stop'
        : state === 'recording'
          ? 'Recording… stop'
          : 'Transcribing…';

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="outline"
        size="lg"
        onClick={handleClick}
        disabled={disabled || state === 'transcribing'}
        title={
          webSpeechAvailable
            ? 'Speak your request. The app turns speech into text.'
            : 'Record your request and transcribe it with your OpenAI-compatible key.'
        }
        className={cn(
          'min-w-[118px]',
          (state === 'listening' || state === 'recording') &&
            'border-accent text-accent ring-2 ring-accent/25',
        )}
      >
        <span
          className={cn(
            'h-2 w-2 rounded-full',
            state === 'listening' || state === 'recording'
              ? 'animate-pulse bg-accent'
              : state === 'transcribing'
                ? 'animate-pulse bg-ink-soft'
                : 'bg-ink-soft',
          )}
        />
        {label}
      </Button>

      {state === 'recording' && !hint && (
        <p className="max-w-[220px] font-mono text-[10px] text-ink-soft">
          Recording. Click stop to transcribe.
        </p>
      )}
      {state === 'listening' && !hint && (
        <p className="max-w-[220px] font-mono text-[10px] text-ink-soft">Speak now.</p>
      )}
      {hint && <p className="max-w-[240px] text-[11px] text-ink-soft">{hint}</p>}
      {error && (
        <p role="alert" className="max-w-[260px] text-xs leading-snug text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
