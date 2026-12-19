import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { isTauriRuntime } from './env';

/** Save text to a file the user picks. Returns false when the user cancels. */
export async function saveTextFile(defaultName: string, contents: string): Promise<boolean> {
  if (isTauriRuntime()) {
    const path = await save({
      defaultPath: defaultName,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (!path) return false;
    await invoke('write_text_file', { path, contents });
    return true;
  }

  const blob = new Blob([contents], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = defaultName;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

/** Ask the user for a JSON file and return its text. Returns null when cancelled. */
export async function pickTextFile(): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await open({
      multiple: false,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return invoke<string>('read_text_file', { path: selected });
  }

  return new Promise<string | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file.text().then(
        (text) => resolve(text),
        () => resolve(null),
      );
    };
    input.click();
  });
}
