import type { Spec } from '../../core/ir';
import { parseSpec } from '../../core/ir';
import type { Clarification, Mode } from '../../core/pipeline/types';
import type { RenderTarget } from '../../core/render';
import { isTauriRuntime } from '../env';
import { getDatabase } from './client';
import type Database from '@tauri-apps/plugin-sql';

export interface StoredSpec {
  id: string;
  created_at: string;
  ir: Spec;
  input_text: string;
  mode: Mode;
  provider?: string;
  model?: string;
  prompt_version?: string;
  user_edited: boolean;
  edited_output?: string;
  edited_target?: RenderTarget;
  clarifications: Clarification[];
}

interface SpecRow {
  id: string;
  created_at: string;
  ir_json: string;
  input_text: string;
  mode: Mode;
  provider: string | null;
  model: string | null;
  prompt_version: string | null;
  user_edited: number;
  edited_output: string | null;
  edited_target: string | null;
  clarifications_json: string | null;
}

const FALLBACK_KEY = 'yapcompiler:specs';

function parseClarifications(raw: string | null | undefined): Clarification[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Clarification =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Clarification).question === 'string' &&
          typeof (item as Clarification).answer === 'string',
      )
      .map((item) => ({ question: item.question, answer: item.answer }));
  } catch {
    return [];
  }
}

function normalizeClarifications(value: unknown): Clarification[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is Clarification =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as Clarification).question === 'string' &&
        typeof (item as Clarification).answer === 'string',
    )
    .map((item) => ({ question: item.question, answer: item.answer }));
}

function rowToStoredSpec(row: SpecRow): StoredSpec {
  return {
    id: row.id,
    created_at: row.created_at,
    ir: parseSpec(JSON.parse(row.ir_json) as unknown),
    input_text: row.input_text,
    mode: row.mode,
    provider: row.provider ?? undefined,
    model: row.model ?? undefined,
    prompt_version: row.prompt_version ?? undefined,
    user_edited: Boolean(row.user_edited),
    edited_output: row.edited_output ?? undefined,
    edited_target: (row.edited_target as RenderTarget | null) ?? undefined,
    clarifications: parseClarifications(row.clarifications_json),
  };
}

function recordToParams(record: StoredSpec): unknown[] {
  return [
    record.id,
    record.created_at,
    JSON.stringify(record.ir),
    record.input_text,
    record.mode,
    record.provider ?? null,
    record.model ?? null,
    record.prompt_version ?? null,
    record.user_edited ? 1 : 0,
    record.edited_output ?? null,
    record.edited_target ?? null,
    JSON.stringify(record.clarifications ?? []),
  ];
}

const SPEC_COLUMNS =
  'id, created_at, ir_json, input_text, mode, provider, model, prompt_version, user_edited, edited_output, edited_target, clarifications_json';

async function insertSpec(database: Database, record: StoredSpec): Promise<void> {
  await database.execute(
    `INSERT OR REPLACE INTO specs
      (id, created_at, ir_json, input_text, mode, provider, model, prompt_version, user_edited, edited_output, edited_target, clarifications_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    recordToParams(record),
  );
}

function readFallbackSpecs(): StoredSpec[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as StoredSpec[]).map((spec) => ({
      ...spec,
      clarifications: normalizeClarifications(spec.clarifications),
    }));
  } catch {
    return [];
  }
}

function writeFallbackSpecs(specs: StoredSpec[]): void {
  localStorage.setItem(FALLBACK_KEY, JSON.stringify(specs));
}

function sortNewestFirst(specs: StoredSpec[]): StoredSpec[] {
  return [...specs].sort((left, right) => {
    if (left.created_at !== right.created_at) {
      return right.created_at.localeCompare(left.created_at);
    }
    return right.id.localeCompare(left.id);
  });
}

export async function listSpecs(limit = 100): Promise<StoredSpec[]> {
  if (!isTauriRuntime()) {
    return sortNewestFirst(readFallbackSpecs()).slice(0, limit);
  }

  const database = await getDatabase();
  const rows = await database.select<SpecRow[]>(
    `SELECT ${SPEC_COLUMNS}
     FROM specs ORDER BY created_at DESC, id DESC LIMIT ?`,
    [limit],
  );
  return rows.map(rowToStoredSpec);
}

export async function getSpec(id: string): Promise<StoredSpec | null> {
  if (!isTauriRuntime()) {
    return readFallbackSpecs().find((spec) => spec.id === id) ?? null;
  }

  const database = await getDatabase();
  const rows = await database.select<SpecRow[]>(
    `SELECT ${SPEC_COLUMNS}
     FROM specs WHERE id = ?`,
    [id],
  );
  return rows.length > 0 ? rowToStoredSpec(rows[0]) : null;
}

export async function saveSpec(record: StoredSpec): Promise<void> {
  if (!isTauriRuntime()) {
    const specs = readFallbackSpecs().filter((spec) => spec.id !== record.id);
    specs.push(record);
    writeFallbackSpecs(sortNewestFirst(specs));
    return;
  }

  const database = await getDatabase();
  await insertSpec(database, record);
}

export async function updateSpecEdit(
  id: string,
  editedOutput: string,
  editedTarget: RenderTarget,
): Promise<void> {
  if (!isTauriRuntime()) {
    const specs = readFallbackSpecs().map((spec) =>
      spec.id === id
        ? {
            ...spec,
            user_edited: true,
            edited_output: editedOutput,
            edited_target: editedTarget,
          }
        : spec,
    );
    writeFallbackSpecs(specs);
    return;
  }

  const database = await getDatabase();
  await database.execute(
    'UPDATE specs SET user_edited = 1, edited_output = ?, edited_target = ? WHERE id = ?',
    [editedOutput, editedTarget, id],
  );
}

export async function deleteSpec(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    writeFallbackSpecs(readFallbackSpecs().filter((spec) => spec.id !== id));
    return;
  }

  const database = await getDatabase();
  await database.execute('DELETE FROM specs WHERE id = ?', [id]);
}

export async function countSpecs(): Promise<number> {
  if (!isTauriRuntime()) {
    return readFallbackSpecs().length;
  }

  const database = await getDatabase();
  const rows = await database.select<Array<{ count: number }>>(
    'SELECT COUNT(*) AS count FROM specs',
  );
  return Number(rows[0]?.count ?? 0);
}

export async function exportAllSpecs(): Promise<StoredSpec[]> {
  if (!isTauriRuntime()) {
    const specs = readFallbackSpecs();
    return [...specs].sort((left, right) => left.created_at.localeCompare(right.created_at));
  }

  const database = await getDatabase();
  const rows = await database.select<SpecRow[]>(
    `SELECT ${SPEC_COLUMNS}
     FROM specs ORDER BY created_at ASC, id ASC`,
  );
  return rows.map(rowToStoredSpec);
}

export async function importSpecs(records: StoredSpec[]): Promise<{ added: number; skipped: number }> {
  if (!isTauriRuntime()) {
    const existing = readFallbackSpecs();
    const existingIds = new Set(existing.map((spec) => spec.id));
    let added = 0;
    let skipped = 0;

    for (const record of records) {
      if (existingIds.has(record.id)) {
        skipped += 1;
        continue;
      }
      existing.push(record);
      existingIds.add(record.id);
      added += 1;
    }

    writeFallbackSpecs(sortNewestFirst(existing));
    return { added, skipped };
  }

  const database = await getDatabase();
  const existingRows = await database.select<Array<{ id: string }>>('SELECT id FROM specs');
  const existingIds = new Set(existingRows.map((row) => row.id));
  let added = 0;
  let skipped = 0;

  for (const record of records) {
    if (existingIds.has(record.id)) {
      skipped += 1;
      continue;
    }
    await database.execute(
      `INSERT INTO specs
        (id, created_at, ir_json, input_text, mode, provider, model, prompt_version, user_edited, edited_output, edited_target, clarifications_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      recordToParams(record),
    );
    existingIds.add(record.id);
    added += 1;
  }

  return { added, skipped };
}

export async function pruneSpecs(keepCount: number): Promise<number> {
  if (!isTauriRuntime()) {
    const allSpecs = sortNewestFirst(readFallbackSpecs());
    const removed = Math.max(0, allSpecs.length - keepCount);
    writeFallbackSpecs(allSpecs.slice(0, keepCount));
    return removed;
  }

  const database = await getDatabase();
  const before = await countSpecs();
  await database.execute(
    `DELETE FROM specs
     WHERE id NOT IN (
       SELECT id FROM specs ORDER BY created_at DESC, id DESC LIMIT ?
     )`,
    [keepCount],
  );
  const after = await countSpecs();
  return Math.max(0, before - after);
}
