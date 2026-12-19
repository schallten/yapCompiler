import { useState } from 'react';
import {
  BYOK_PRESETS,
  getByokPreset,
  type ByokConfig,
  type ByokPresetKey,
} from '../../adapters/providers/config';
import { createProvider, testProviderConnection } from '../../adapters/providers';
import { getSecret, secretAccountForPreset, setSecret } from '../../adapters/secrets';
import { getErrorMessage } from '../lib/errors';
import { Button } from './ui/Button';

interface ByokSetupPanelProps {
  initial?: ByokConfig;
  savedKeyPresets?: ByokPresetKey[];
  onConnected: (config: ByokConfig) => void | Promise<void>;
}

interface TestState {
  status: 'idle' | 'testing' | 'success' | 'error';
  message?: string;
}

export function ByokSetupPanel({
  initial,
  savedKeyPresets = [],
  onConnected,
}: ByokSetupPanelProps) {
  const initialPreset = initial ? getByokPreset(initial.presetKey) : BYOK_PRESETS[0];
  const [presetKey, setPresetKey] = useState<ByokPresetKey>(initial?.presetKey ?? 'openai');
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl ?? initialPreset.defaultBaseUrl);
  const [model, setModel] = useState(initial?.model ?? initialPreset.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [testState, setTestState] = useState<TestState>({ status: 'idle' });

  const preset = getByokPreset(presetKey);
  const hasSavedKey = savedKeyPresets.includes(presetKey);
  const resolvedBaseUrl = baseUrl.trim() || preset.defaultBaseUrl;

  function handlePresetChange(nextKey: ByokPresetKey) {
    const nextPreset = getByokPreset(nextKey);
    setPresetKey(nextKey);
    setBaseUrl(nextPreset.defaultBaseUrl);
    setModel(nextPreset.defaultModel);
    setApiKey('');
    setTestState({ status: 'idle' });
  }

  async function handleTest() {
    setTestState({ status: 'testing' });

    try {
      if (!model.trim()) {
        throw new Error('Enter a model name first.');
      }
      if (!resolvedBaseUrl) {
        throw new Error('Enter the base URL for this OpenAI-compatible provider.');
      }

      const typedKey = apiKey.trim();
      let keyToUse = typedKey;
      if (!keyToUse && hasSavedKey) {
        keyToUse = (await getSecret(secretAccountForPreset(presetKey))) ?? '';
      }
      if (!keyToUse) {
        throw new Error(`Paste your ${preset.label} API key first.`);
      }

      const provider = createProvider({
        id: preset.providerId,
        baseUrl: resolvedBaseUrl,
        apiKey: keyToUse,
        model: model.trim(),
      });

      await testProviderConnection(provider);

      if (typedKey) {
        await setSecret(secretAccountForPreset(presetKey), typedKey);
      }

      setTestState({
        status: 'success',
        message: `Connected — ${model.trim()} responded successfully.`,
      });
    } catch (error) {
      setTestState({
        status: 'error',
        message: getErrorMessage(error, 'Connection test failed.'),
      });
    }
  }

  function handleConnect() {
    if (testState.status !== 'success') return;
    void onConnected({
      presetKey,
      baseUrl: resolvedBaseUrl,
      model: model.trim(),
    });
  }

  function changeField(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setTestState({ status: 'idle' });
    };
  }

  const inputClasses =
    'h-9 w-full rounded-lg border border-line bg-paper px-3 text-sm text-ink placeholder:text-ink-soft/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
            Provider
          </span>
          <select
            value={presetKey}
            onChange={(event) => handlePresetChange(event.target.value as ByokPresetKey)}
            className={`${inputClasses} mt-1`}
          >
            {BYOK_PRESETS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
            Model
          </span>
          <input
            value={model}
            onChange={(event) => changeField(setModel)(event.target.value)}
            placeholder={preset.defaultModel || 'model-id'}
            className={`${inputClasses} mt-1 font-mono text-xs`}
            spellCheck={false}
          />
        </label>
      </div>

      {presetKey === 'openrouter' && (
        <p className="text-[11px] leading-relaxed text-ink-soft">
          Free models work too. Try{' '}
          <button
            type="button"
            onClick={() => changeField(setModel)('openrouter/free')}
            className="font-mono text-[11px] text-accent underline-offset-2 hover:underline"
          >
            openrouter/free
          </button>{' '}
          — no credits needed.
        </p>
      )}

      {preset.needsBaseUrl && (
        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
            Base URL
          </span>
          <input
            value={baseUrl}
            onChange={(event) => changeField(setBaseUrl)(event.target.value)}
            placeholder="https://example.com/v1"
            className={`${inputClasses} mt-1 font-mono text-xs`}
            spellCheck={false}
          />
        </label>
      )}

      <label className="block">
        <span className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
          API key
        </span>
        <input
          type="password"
          value={apiKey}
          onChange={(event) => changeField(setApiKey)(event.target.value)}
          placeholder={
            hasSavedKey
              ? 'Saved key found — leave blank to reuse it'
              : `Paste your ${preset.label} API key`
          }
          className={`${inputClasses} mt-1 font-mono text-xs`}
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <p className="text-[11px] leading-relaxed text-ink-soft">
        Your key goes straight to the OS keychain. It is never written to history, exports, or
        logs.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleTest()}
          disabled={testState.status === 'testing'}
        >
          {testState.status === 'testing' ? 'Testing…' : 'Test'}
        </Button>

        {testState.status === 'success' && (
          <Button size="sm" onClick={handleConnect}>
            Use BYOK →
          </Button>
        )}
      </div>

      {testState.status === 'success' && (
        <p className="text-sm text-moss">✓ {testState.message}</p>
      )}
      {testState.status === 'error' && (
        <p role="alert" className="text-sm text-danger">
          {testState.message}
        </p>
      )}
    </div>
  );
}
