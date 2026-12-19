import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { compile } from '../src/core/pipeline';
import { PROMPT_VERSION } from '../src/core/prompts';
import type { CompletionRequest, Provider } from '../src/core/ports';
import { createOllamaProvider } from '../src/adapters/providers/ollama';
import { DEFAULT_OLLAMA_MODEL } from '../src/adapters/providers/config';
import { loadCases, type Transcript } from './lib';

/**
 * Re-record transcript.json for requires_ai cases with a live provider.
 * Usage: bun run eval:record -- --provider ollama --model llama3.1:8b [--case 050]
 */
function readArg(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

const providerName = readArg('provider', 'ollama');
const model = readArg('model', DEFAULT_OLLAMA_MODEL);
const onlyCase = readArg('case', '');

if (providerName !== 'ollama') {
  console.error('Only --provider ollama is supported for recording right now.');
  process.exit(1);
}

const casesDir = path.resolve(import.meta.dir, 'cases');
const cases = loadCases(casesDir).filter(
  (item) =>
    item.expected.tags.includes('requires_ai') &&
    (!onlyCase || item.id.includes(onlyCase)),
);

if (cases.length === 0) {
  console.error('No requires_ai cases matched.');
  process.exit(1);
}

const inner = createOllamaProvider({ model });
let recorded = 0;
let failed = 0;

for (const evalCase of cases) {
  const responses: string[] = [];
  const provider: Provider = {
    id: 'ollama',
    label: 'Ollama',
    listModels: () => inner.listModels(),
    async complete(request: CompletionRequest) {
      const result = await inner.complete(request);
      responses.push(result.text);
      return result;
    },
  };

  try {
    await compile(evalCase.input, {
      mode: 'local',
      provider,
      model,
      now: new Date(),
      id: `record-${evalCase.id}`,
    });

    const transcript: Transcript = {
      prompt_version: PROMPT_VERSION,
      provider: providerName,
      model,
      recorded_at: new Date().toISOString(),
      responses,
    };
    writeFileSync(
      path.join(casesDir, evalCase.id, 'transcript.json'),
      `${JSON.stringify(transcript, null, 2)}\n`,
    );
    recorded += 1;
    console.log(`recorded ${evalCase.id} (${responses.length} model calls)`);
  } catch (error) {
    failed += 1;
    const message = error instanceof Error ? error.message : String(error);
    console.error(`failed ${evalCase.id}: ${message}`);
  }
}

console.log(`\nRecorded ${recorded} transcripts, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
