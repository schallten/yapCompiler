import { afterEach, describe, expect, test } from 'bun:test';
import { createOpenAiCompatibleProvider } from '../src/adapters/providers/openaiCompatible';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('openai-compatible empty response handling', () => {
  test('retries once with more tokens when a reasoning model hits the limit', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (bodies.length === 1) {
        return jsonResponse({
          choices: [
            {
              finish_reason: 'length',
              message: { content: null, reasoning: 'thinking about the request' },
            },
          ],
        });
      }
      return jsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '{"intent_type":"feature"}' },
          },
        ],
      });
    }) as typeof fetch;

    const provider = createOpenAiCompatibleProvider({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-test-key-12345678',
      model: 'some/reasoning-model',
      label: 'OpenRouter',
    });

    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
      jsonSchema: { type: 'object', properties: { intent_type: { type: 'string' } } },
      temperature: 0,
      maxTokens: 100,
      signal: new AbortController().signal,
    });

    expect(bodies.length).toBe(2);
    expect(bodies[0].max_tokens).toBe(100);
    expect(bodies[1].max_tokens).toBe(300);
    expect(result.text).toBe('{"intent_type":"feature"}');
  });

  test('empty response reports the finish reason and reasoning-only hint', async () => {
    globalThis.fetch = (async () =>
      jsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '', reasoning: 'private chain of thought' },
          },
        ],
      })) as unknown as typeof fetch;

    const provider = createOpenAiCompatibleProvider({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-test-key-12345678',
      model: 'some/reasoning-model',
      label: 'OpenRouter',
    });

    await expect(
      provider.complete({
        messages: [{ role: 'user', content: 'hi' }],
        temperature: 0,
        maxTokens: 100,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/OpenRouter returned an empty response.*reasoning text/);
  });

  test('reads content sent as an array of text parts', async () => {
    globalThis.fetch = (async () =>
      jsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: [{ type: 'text', text: '{"intent_type":' }, { type: 'text', text: '"bugfix"}' }] },
          },
        ],
      })) as unknown as typeof fetch;

    const provider = createOpenAiCompatibleProvider({
      baseUrl: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-test-key-12345678',
      model: 'some/model',
      label: 'OpenRouter',
    });

    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hi' }],
      temperature: 0,
      maxTokens: 100,
      signal: new AbortController().signal,
    });

    expect(result.text).toBe('{"intent_type":"bugfix"}');
  });
});
