import type { Provider, ProviderId } from '../../core/ports';
import { getSecret, secretAccountForPreset } from '../secrets';
import { createAnthropicProvider } from './anthropic';
import { getByokPreset, type AppModeConfig } from './config';
import { createGeminiProvider } from './gemini';
import { createOllamaProvider } from './ollama';
import { createOpenAiCompatibleProvider } from './openaiCompatible';

export interface ProviderRuntimeConfig {
  id: ProviderId;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

export function createProvider(config: ProviderRuntimeConfig): Provider {
  if (config.id === 'ollama') {
    return createOllamaProvider({ baseUrl: config.baseUrl, model: config.model });
  }

  if (config.id === 'anthropic') {
    if (!config.apiKey) throw new Error('Anthropic requires an API key.');
    return createAnthropicProvider({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    });
  }

  if (config.id === 'gemini') {
    if (!config.apiKey) throw new Error('Gemini requires an API key.');
    return createGeminiProvider({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    });
  }

  if (!config.baseUrl) {
    throw new Error('OpenAI-compatible providers need a base URL.');
  }
  if (!config.apiKey) {
    throw new Error('OpenAI-compatible providers need an API key.');
  }

  return createOpenAiCompatibleProvider({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
  });
}

export interface ConfiguredProvider {
  provider: Provider;
  model: string;
  mode: 'local' | 'byok';
}

export async function createProviderForMode(
  config: AppModeConfig,
  mode: 'local' | 'byok',
): Promise<ConfiguredProvider | null> {
  if (mode === 'local') {
    if (!config.local) return null;
    return {
      provider: createProvider({
        id: 'ollama',
        baseUrl: config.local.baseUrl,
        model: config.local.model,
      }),
      model: config.local.model,
      mode: 'local',
    };
  }

  if (!config.byok) return null;

  const preset = getByokPreset(config.byok.presetKey);
  const baseUrl = config.byok.baseUrl.trim() || preset.defaultBaseUrl;
  if (!baseUrl) {
    throw new Error(`A base URL is required for ${preset.label}.`);
  }

  const apiKey = await getSecret(secretAccountForPreset(config.byok.presetKey));
  if (!apiKey) {
    throw new Error(`No saved API key for ${preset.label}. Add it from the mode chip.`);
  }

  return {
    provider: createProvider({
      id: preset.providerId,
      baseUrl,
      apiKey,
      model: config.byok.model,
    }),
    model: config.byok.model,
    mode: 'byok',
  };
}

export async function testProviderConnection(provider: Provider): Promise<void> {
  await provider.complete({
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    temperature: 0,
    maxTokens: 1,
    signal: new AbortController().signal,
  });
}

export { secretAccountForPreset } from '../secrets';
