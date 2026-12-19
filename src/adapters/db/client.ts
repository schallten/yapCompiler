import Database from '@tauri-apps/plugin-sql';
import { isTauriRuntime } from '../env';

const DATABASE_URL = 'sqlite:yapcompiler.db';

let databasePromise: Promise<Database> | null = null;

export async function getDatabase(): Promise<Database> {
  if (!isTauriRuntime()) {
    throw new Error('SQLite is only available inside the desktop app.');
  }

  if (!databasePromise) {
    databasePromise = Database.load(DATABASE_URL);
  }

  return databasePromise;
}
