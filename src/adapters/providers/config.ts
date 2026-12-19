import type { Mode } from '../../core/pipeline/types';
import type { ProviderId } from '../../core/ports';

export type ByokPresetKey = 'openai' | 'openrouter' | 'anthropic' | 'gemini' | 'custom';

export interface ByokPreset {
  key: ByokPresetKey;
  label: string;
  providerId: ProviderId;
  defaultBaseUrl: string;
  defaultModel: string;
  needsBaseUrl: boolean;
}

export const BYOK_PRESETS: ByokPreset[] = [
  {
    key: 'openai',
    label: 'OpenAI',
    providerId: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    needsBaseUrl: false,
  },
  {
    key: 'anthropic',
    label: 'Anthropic',
    providerId: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-haiku-latest',
    needsBaseUrl: false,
  },
  {
    key: 'gemini',
    label: 'Gemini',
    providerId: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    needsBaseUrl: false,
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    providerId: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    needsBaseUrl: false,
  },
  {
    key: 'custom',
    label: 'Custom OpenAI-compatible URL',
    providerId: 'openai-compatible',
    defaultBaseUrl: '',
    defaultModel: '',
    needsBaseUrl: true,
  },
];

export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
export const DEFAULT_OLLAMA_MODEL = 'llama3.1:8b';
export const SUGGESTED_OLLAMA_MODELS = ['llama3.1:8b', 'qwen2.5:7b', 'mistral:7b'];

export interface LocalConfig {
  baseUrl: string;
  model: string;
}

export interface ByokConfig {
  presetKey: ByokPresetKey;
  baseUrl: string;
  model: string;
}

export interface AppModeConfig {
  currentMode: Mode;
  local?: LocalConfig;
  byok?: ByokConfig;
  lastAiMode?: 'local' | 'byok';
}

export const DEFAULT_MODE_CONFIG: AppModeConfig = { currentMode: 'basic' };

export function getByokPreset(key: ByokPresetKey): ByokPreset {
  return BYOK_PRESETS.find((preset) => preset.key === key) ?? BYOK_PRESETS[0];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseModeConfig(rawValue: string | null): AppModeConfig {
  if (!rawValue) return DEFAULT_MODE_CONFIG;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    return DEFAULT_MODE_CONFIG;
  }

  if (!isRecord(parsed)) return DEFAULT_MODE_CONFIG;

  const currentMode: Mode =
    parsed.currentMode === 'local' || parsed.currentMode === 'byok' ? parsed.currentMode : 'basic';

  let local: LocalConfig | undefined;
  if (isRecord(parsed.local) && typeof parsed.local.model === 'string') {
    local = {
      baseUrl:
        typeof parsed.local.baseUrl === 'string' && parsed.local.baseUrl
          ? parsed.local.baseUrl
          : DEFAULT_OLLAMA_URL,
      model: parsed.local.model,
    };
  }

  let byok: ByokConfig | undefined;
  const rawByok = parsed.byok;
  if (
    isRecord(rawByok) &&
    typeof rawByok.presetKey === 'string' &&
    BYOK_PRESETS.some((preset) => preset.key === rawByok.presetKey) &&
    typeof rawByok.model === 'string'
  ) {
    const preset = getByokPreset(rawByok.presetKey as ByokPresetKey);
    byok = {
      presetKey: rawByok.presetKey as ByokPresetKey,
      baseUrl: typeof rawByok.baseUrl === 'string' ? rawByok.baseUrl : preset.defaultBaseUrl,
      model: rawByok.model,
    };
  }

  const lastAiMode =
    parsed.lastAiMode === 'local' || parsed.lastAiMode === 'byok'
      ? parsed.lastAiMode
      : undefined;

  const safeCurrentMode =
    (currentMode === 'local' && local) || (currentMode === 'byok' && byok) ? currentMode : 'basic';

  return { currentMode: safeCurrentMode, local, byok, lastAiMode };
}

/** Which AI mode should "Recompile with AI" use? */
export function resolveAiMode(
  config: AppModeConfig,
  preferredMode?: Mode,
): 'local' | 'byok' | null {
  if (preferredMode === 'local' || preferredMode === 'byok') return preferredMode;
  if (config.currentMode === 'local' || config.currentMode === 'byok') {
    return config.currentMode;
  }
  if (config.lastAiMode) return config.lastAiMode;
  if (config.local) return 'local';
  if (config.byok) return 'byok';
  return null;
}
