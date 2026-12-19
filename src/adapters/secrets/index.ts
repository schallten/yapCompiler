import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from '../env';

// Browser-only fallback for UI development. It never touches disk.
const browserSecrets = new Map<string, string>();

export function secretAccountForPreset(presetKey: string): string {
  return `api-key:${presetKey}`;
}

export async function getSecret(account: string): Promise<string | null> {
  if (isTauriRuntime()) {
    return invoke<string | null>('secret_get', { account });
  }
  return browserSecrets.get(account) ?? null;
}

export async function setSecret(account: string, secret: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('secret_set', { account, secret });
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
