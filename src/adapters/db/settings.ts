import { isTauriRuntime } from '../env';
import { getDatabase } from './client';

const FALLBACK_KEY = 'yapcompiler:settings';

function readFallbackSettings(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeFallbackSettings(settings: Record<string, string>): void {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(settings));
}

export async function getSetting(key: string): Promise<string | null> {
  if (!isTauriRuntime()) {
    return readFallbackSettings()[key] ?? null;
  }

  const database = await getDatabase();
  const rows = await database.select<Array<{ value: string }>>(
    'SELECT value FROM settings WHERE key = ?',
    [key],
  );
  return rows.length > 0 ? rows[0].value : null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  if (!isTauriRuntime()) {
    const settings = readFallbackSettings();
    settings[key] = value;
    writeFallbackSettings(settings);
    return;
  }

  const database = await getDatabase();
  await database.execute(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export async function deleteSetting(key: string): Promise<void> {
  if (!isTauriRuntime()) {
    const settings = readFallbackSettings();
    delete settings[key];
    writeFallbackSettings(settings);
    return;
  }

  const database = await getDatabase();
  await database.execute('DELETE FROM settings WHERE key = ?', [key]);
}
