import { afterEach, describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { parseSpec } from '../src/core/ir';
import { compile } from '../src/core/pipeline';
import {
  parseModelJson,
  requireStageProvider,
  runModelStage,
} from '../src/core/pipeline/modelStage';
import {
  AbortedError,
  ModelOutputError,
  type CompletionRequest,
  type Provider,
} from '../src/core/ports';
import { PROMPT_VERSION } from '../src/core/prompts';
import { createAnthropicProvider } from '../src/adapters/providers/anthropic';
import { parseModeConfig, resolveAiMode } from '../src/adapters/providers/config';
import { createGeminiProvider } from '../src/adapters/providers/gemini';
import { providerHttpError } from '../src/adapters/providers/helpers';
import { createOllamaProvider } from '../src/adapters/providers/ollama';
import { createOpenAiCompatibleProvider } from '../src/adapters/providers/openaiCompatible';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');

function scriptedProvider(responses: string[]): Provider & { calls: CompletionRequest[] } {
  const calls: CompletionRequest[] = [];
  let index = 0;

  return {
    id: 'ollama',
    label: 'Fake Ollama',
    calls,
    async listModels() {
      return [];
    },
    async complete(request) {
      calls.push(request);
      const text = responses[Math.min(index, responses.length - 1)];
      index += 1;
      return { text };
    },
  };
}

const VALID_STAGE_RESPONSES = [
  JSON.stringify({ intent_type: 'feature' }),
  JSON.stringify({
    goal: 'Add a dark mode to the settings page',
    scope: { include: ['settings page'], exclude: ['database'] },
    requirements: [{ statement: 'Add a dark mode toggle to settings', priority: 'must' }],
    constraints: [{ statement: 'Do not touch the database', kind: 'must-not' }],
    non_goals: ['Redesigning other pages'],
    assumptions: [
      {
        statement: 'Theme preference is stored in local storage',
        confidence: 0.9,
        needs_confirmation: false,
      },
    ],
    open_questions: [],
  }),
  JSON.stringify({
    tasks: [
      {
        title: 'Add theme state',
        detail: 'Create a theme preference with light and dark values.',
        priority: 'high',
      },
      {
        title: 'Style the settings page',
        detail: 'Apply the selected theme when dark mode is active.',
        priority: 'medium',
        files_hint: ['src/settings.tsx'],
      },
    ],
  }),
  JSON.stringify({
    acceptance_criteria: [
      { criterion: 'Dark mode toggle persists after reload', verify: 'manual' },
    ],
    risks: [{ risk: 'Theme flickers on load', mitigation: 'Apply the theme before first paint' }],
  }),
];

describe('M1 AI pipeline stages', () => {
  test('runs all four model stages with structured output and provenance', async () => {
    const provider = scriptedProvider(VALID_STAGE_RESPONSES);
    const result = await compile(
      'Add a dark mode to the settings page. Do not touch the database.',
      {
        mode: 'local',
        provider,
        model: 'llama3.1:8b',
        now: FIXED_NOW,
      },
    );

    expect(() => parseSpec(result.spec)).not.toThrow();
    expect(result.spec.intent_type).toBe('feature');
    expect(result.spec.source).toEqual({
      text: 'Add a dark mode to the settings page. Do not touch the database.',
      mode: 'local',
      provider: 'ollama',
      model: 'llama3.1:8b',
      prompt_version: PROMPT_VERSION,
    });
    expect(result.spec.goal).toBe('Add a dark mode to the settings page');
    expect(result.spec.constraints.map((item) => item.kind)).toEqual(['must-not']);
    expect(result.spec.tasks.map((task) => task.id)).toEqual(['task-1', 'task-2']);
    expect(result.spec.tasks[1].files_hint).toEqual(['src/settings.tsx']);
    expect(result.spec.acceptance_criteria.length).toBeGreaterThanOrEqual(2);
    expect(result.rendered).toContain('Do not touch the database');
    expect(result.rendered).toContain('Dark mode toggle persists after reload');
    expect(result.rendered).toContain('Theme preference is stored in local storage');
    expect(result.rendered).toContain('Do not touch the database');

    expect(provider.calls.length).toBe(4);
    for (const call of provider.calls) {
      expect(call.temperature).toBe(0);
      expect(call.jsonSchema).toBeDefined();
      expect(call.maxTokens).toBeGreaterThan(0);
    }
    expect(provider.calls.map((call) => call.messages[0].content)).toEqual([
      expect.stringContaining('classification stage'),
      expect.stringContaining('extraction stage'),
      expect.stringContaining('decomposition stage'),
      expect.stringContaining('derivation stage'),
    ]);
  });

  test('requires a provider for AI modes', async () => {
    await expect(compile('Add dark mode', { mode: 'local', now: FIXED_NOW })).rejects.toThrow(
      /No model provider/,
    );
    expect(() => requireStageProvider({ mode: 'byok' })).toThrow(/No model provider/);
    expect(() => requireStageProvider({ mode: 'basic' })).toThrow(/No model provider/);
  });

  test('parseModelJson strips json code fences and reports schema issues', () => {
    const schema = z.object({ value: z.number() });

    expect(parseModelJson(schema, '```json\n{"value": 2}\n```')).toEqual({
      ok: true,
      value: { value: 2 },
    });

    const invalid = parseModelJson(schema, '{"value":"two"}');
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error).toContain('schema mismatch');
      expect(invalid.error).toContain('value');
    }

    const notJson = parseModelJson(schema, 'hello');
    expect(notJson.ok).toBe(false);
    if (!notJson.ok) expect(notJson.error).toContain('invalid JSON');
  });

  test('repairs a bad model response once and succeeds', async () => {
    const schema = z.object({ value: z.number() });
    const provider = scriptedProvider(['not json at all', '```json\n{"value": 7}\n```']);

    const value = await runModelStage({
      stage: 'extract',
      provider,
      messages: [{ role: 'user', content: 'Return value' }],
      schema,
      maxTokens: 100,
    });

    expect(value).toEqual({ value: 7 });
    expect(provider.calls.length).toBe(2);
    expect(provider.calls[1].messages.map((message) => message.role)).toEqual([
      'user',
      'assistant',
      'user',
    ]);
    expect(provider.calls[1].messages[1].content).toBe('not json at all');
    expect(provider.calls[1].messages[2].content).toContain('did not match');

    await expect(
      runModelStage({
        stage: 'extract',
        provider,
        messages: [{ role: 'user', content: 'x' }],
        schema: z.object({ name: z.string() }),
        maxTokens: 100,
      }),
    ).rejects.toBeInstanceOf(ModelOutputError);
    expect(provider.calls.length).toBe(4);
  });

  test('ModelOutputError carries the last raw text after the repair retry fails', async () => {
    const schema = z.object({ value: z.number() });
    const provider = scriptedProvider(['first bad', 'second still bad']);

    try {
      await runModelStage({
        stage: 'derive',
        provider,
        messages: [{ role: 'user', content: 'x' }],
        schema,
        maxTokens: 100,
      });
      throw new Error('expected runModelStage to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ModelOutputError);
      const modelError = error as ModelOutputError;
      expect(modelError.stage).toBe('derive');
      expect(modelError.rawText).toBe('second still bad');
    }
  });

  test('an already-aborted signal stops before calling the provider', async () => {
    const provider = scriptedProvider(['{"value":1}']);
    const controller = new AbortController();
    controller.abort();

    await expect(
      runModelStage({
        stage: 'classify',
        provider,
        messages: [{ role: 'user', content: 'x' }],
        schema: z.object({ value: z.number() }),
        maxTokens: 100,
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(AbortedError);
    expect(provider.calls.length).toBe(0);
  });
});

describe('M1 adapters', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('openai-compatible falls back from json_schema to json_object', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    let callCount = 0;

    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      callCount += 1;
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (callCount === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'response_format json_schema is not supported' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"intent_type":"feature"}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const provider = createOpenAiCompatibleProvider({
      baseUrl: 'https://example.test/v1/',
      apiKey: 'sk-test-key-12345678',
      model: 'test-model',
    });

    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
      jsonSchema: { type: 'object', properties: { intent_type: { type: 'string' } } },
      temperature: 0,
      maxTokens: 50,
      signal: new AbortController().signal,
    });

    expect(callCount).toBe(2);
    expect(bodies[0].model).toBe('test-model');
    expect((bodies[0].response_format as { type: string }).type).toBe('json_schema');
    expect((bodies[1].response_format as { type: string }).type).toBe('json_object');
    expect(result.text).toBe('{"intent_type":"feature"}');
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });

  test('provider errors scrub API keys and bearer tokens', () => {
    const scrubbed = providerHttpError(
      'OpenAI',
      401,
      JSON.stringify({
        error: { message: 'Incorrect API key provided: sk-verysecret123456 and Bearer abc.def' },
      }),
      'my-custom-secret-value',
    );

    expect(scrubbed.message).toContain('401');
    expect(scrubbed.message).not.toContain('sk-verysecret123456');
    expect(scrubbed.message).not.toContain('abc.def');
    expect(scrubbed.message).not.toContain('my-custom-secret-value');
    expect(scrubbed.message).toContain('sk-***');
    expect(scrubbed.message).toContain('Bearer ***');
  });

  test('gemini sanitizes JSON schema for its responseSchema subset', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"intent_type":"bugfix"}' }] } }],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 4 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const provider = createGeminiProvider({
      apiKey: 'AIza-test-key-1234567890',
      model: 'gemini-2.5-flash',
    });

    const schema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      additionalProperties: false,
      properties: {
        items: {
          type: 'array',
          title: 'Items',
          items: {
            type: 'object',
            properties: {
              confidence: { type: 'number', minimum: 0, maximum: 1, default: 0.5 },
              name: { type: 'string', examples: ['a'] },
            },
            required: ['confidence'],
          },
        },
      },
      required: ['items'],
    };

    const result = await provider.complete({
      messages: [
        { role: 'system', content: 'system text' },
        { role: 'user', content: 'user text' },
      ],
      jsonSchema: schema,
      temperature: 0,
      maxTokens: 100,
      signal: new AbortController().signal,
    });

    expect(capturedUrl).toContain('/models/gemini-2.5-flash:generateContent');
    expect(capturedHeaders['x-goog-api-key']).toBe('AIza-test-key-1234567890');
    expect(capturedBody.systemInstruction).toEqual({ parts: [{ text: 'system text' }] });

    const generationConfig = capturedBody.generationConfig as {
      responseMimeType: string;
      responseSchema: Record<string, unknown>;
    };
    expect(generationConfig.responseMimeType).toBe('application/json');

    const responseSchema = generationConfig.responseSchema;
    expect(responseSchema.$schema).toBeUndefined();
    expect(responseSchema.additionalProperties).toBeUndefined();
    const items = responseSchema.properties as Record<string, Record<string, unknown>>;
    expect(items.items.title).toBeUndefined();
    const nested = items.items.items as { properties: Record<string, Record<string, unknown>> };
    expect(nested.properties.confidence).toEqual({ type: 'number' });
    expect(nested.properties.name).toEqual({ type: 'string' });
    expect(result.text).toBe('{"intent_type":"bugfix"}');
    expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 4 });
  });

  test('anthropic sends schema as a forced tool and reads tool_use input', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          content: [{ type: 'tool_use', input: { intent_type: 'refactor' } }],
          usage: { input_tokens: 20, output_tokens: 8 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const provider = createAnthropicProvider({
      apiKey: 'sk-ant-secret-123456',
      model: 'claude-test',
    });

    const schema = { type: 'object', properties: { intent_type: { type: 'string' } } };
    const result = await provider.complete({
      messages: [
        { role: 'system', content: 'system prompt' },
        { role: 'user', content: 'do the thing' },
      ],
      jsonSchema: schema,
      temperature: 0,
      maxTokens: 200,
      signal: new AbortController().signal,
    });

    expect(capturedUrl).toBe('https://api.anthropic.com/v1/messages');
    expect(capturedHeaders['x-api-key']).toBe('sk-ant-secret-123456');
    expect(capturedHeaders['anthropic-version']).toBe('2023-06-01');
    expect(capturedBody.system).toBe('system prompt');
    expect(capturedBody.messages).toEqual([{ role: 'user', content: 'do the thing' }]);
    expect(capturedBody.tools).toEqual([
      {
        name: 'respond',
        description: 'Return the structured JSON result for this stage.',
        input_schema: schema,
      },
    ]);
    expect(capturedBody.tool_choice).toEqual({ type: 'tool', name: 'respond' });
    expect(JSON.parse(result.text)).toEqual({ intent_type: 'refactor' });
  });

  test('ollama sends the JSON schema as format with temperature zero', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          message: { content: '{"intent_type":"docs"}' },
          prompt_eval_count: 9,
          eval_count: 3,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const provider = createOllamaProvider({ model: 'llama3.1:8b' });
    const schema = { type: 'object', properties: { intent_type: { type: 'string' } } };
    const result = await provider.complete({
      messages: [{ role: 'user', content: 'update readme' }],
      jsonSchema: schema,
      temperature: 0,
      maxTokens: 60,
      signal: new AbortController().signal,
    });

    expect(capturedUrl).toBe('http://localhost:11434/api/chat');
    expect(capturedBody.model).toBe('llama3.1:8b');
    expect(capturedBody.format).toEqual(schema);
    expect(capturedBody.stream).toBe(false);
    expect(capturedBody.options).toEqual({ temperature: 0, num_predict: 60 });
    expect(result.text).toBe('{"intent_type":"docs"}');
    expect(result.usage).toEqual({ inputTokens: 9, outputTokens: 3 });
  });

  test('mode config parsing and AI mode resolution are defensive', () => {
    expect(parseModeConfig(null)).toEqual({
      currentMode: 'basic',
      local: undefined,
      byok: undefined,
      lastAiMode: undefined,
    });
    expect(parseModeConfig('not json').currentMode).toBe('basic');

    const parsed = parseModeConfig(
      JSON.stringify({
        currentMode: 'local',
        local: { baseUrl: 'http://localhost:11434', model: 'llama3.1:8b' },
        byok: { presetKey: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
        lastAiMode: 'byok',
      }),
    );
    expect(parsed.currentMode).toBe('local');
    expect(parsed.local?.model).toBe('llama3.1:8b');
    expect(parsed.byok?.presetKey).toBe('openai');

    const broken = parseModeConfig(JSON.stringify({ currentMode: 'byok', byok: { presetKey: 'nope' } }));
    expect(broken.currentMode).toBe('basic');
    expect(broken.byok).toBeUndefined();

    expect(resolveAiMode({ currentMode: 'basic' })).toBeNull();
    expect(resolveAiMode({ currentMode: 'basic', lastAiMode: 'local' })).toBe('local');
    expect(
      resolveAiMode({
        currentMode: 'basic',
        local: { baseUrl: 'http://localhost:11434', model: 'm' },
      }),
    ).toBe('local');
    expect(resolveAiMode({ currentMode: 'basic', byok: { presetKey: 'openai', baseUrl: 'x', model: 'm' } })).toBe('byok');
    expect(
      resolveAiMode(
        {
          currentMode: 'basic',
          local: { baseUrl: 'http://localhost:11434', model: 'm' },
          byok: { presetKey: 'openai', baseUrl: 'x', model: 'm' },
        },
        'byok',
      ),
    ).toBe('byok');
  });
});
