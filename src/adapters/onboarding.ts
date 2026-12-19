import { listSpecs, type StoredSpec } from './db/specs';
import { getSetting } from './db/settings';
import {
  BYOK_PRESETS,
  parseModeConfig,
  type AppModeConfig,
  type ByokPresetKey,
} from './providers/config';
import { probeOllama, type OllamaProbeResult } from './providers/ollamaProbe';
import { getSecret, secretAccountForPreset } from './secrets';

export interface EnvironmentDetection {
  onboardingComplete: boolean;
  upgradeDismissed: boolean;
  savedSpecs: StoredSpec[];
  ollama: OllamaProbeResult;
  savedKeyPresets: ByokPresetKey[];
  modeConfig: AppModeConfig;
}

/** Step 0 — silent detection on launch: Ollama, saved keys, and existing history. */
export async function detectEnvironment(): Promise<EnvironmentDetection> {
  const [onboardingComplete, upgradeDismissed, savedSpecs, ollama, keyChecks, modeConfigRaw] =
    await Promise.all([
      getSetting('onboarding_complete'),
      getSetting('basic_upgrade_dismissed'),
      listSpecs(100),
      probeOllama(),
      Promise.all(
        BYOK_PRESETS.map(async (preset) => ({
          key: preset.key,
          hasKey: Boolean(await getSecret(secretAccountForPreset(preset.key))),
        })),
      ),
      getSetting('mode_config'),
    ]);

  return {
    onboardingComplete: onboardingComplete === 'true',
    upgradeDismissed: upgradeDismissed === 'true',
    savedSpecs,
    ollama,
    savedKeyPresets: keyChecks.filter((item) => item.hasKey).map((item) => item.key),
    modeConfig: parseModeConfig(modeConfigRaw),
  };
}
