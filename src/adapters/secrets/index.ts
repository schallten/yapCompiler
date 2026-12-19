import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '../env';

// Browser-only fallback for UI development. It never touches disk.
const browserSecrets = new Map<string, string>();

export function secretAccountForPreset(presetKey: string): string {
  return `api-key:${presetKey}`;
}

export async function getSecret(account: string): Promise<string | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<string | null>('secret_get', { account });
    } catch {
      // The OS keychain can be locked, missing, or still starting.
      // Treat it as "no saved key" so the app still opens.
      return null;
    }
  }
  return browserSecrets.get(account) ?? null;
}

export async function setSecret(account: string, secret: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('secret_set', { account, secret });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Could not save the key in the OS keychain (${scrubSecrets(detail)}). Make sure the system keyring (Secret Service or KWallet) is running and unlocked, then try again.`,
      );
    }
    return;
  }
  browserSecrets.set(account, secret);
}

export async function deleteSecret(account: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('secret_delete', { account });
    return;
  }
  browserSecrets.delete(account);
}

/** Remove API-key-shaped text so errors never show a user's key. */
export function scrubSecrets(text: string): string {
  return text
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, 'sk-***')
    .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, 'AIza***')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer ***');
}

export function scrubSecretFromText(text: string, secret?: string | null): string {
  let scrubbed = scrubSecrets(text);
  if (secret && secret.length >= 4) {
    scrubbed = scrubbed.split(secret).join('***');
  }
  return scrubbed;
}
