import type {
  CompletionRequest,
  CompletionResult,
  ModelInfo,
  Provider,
} from '../../core/ports';
import { httpRequest, withAbort } from '../net/http';
import { parseJsonBody, providerHttpError } from './helpers';

export interface OpenAiCompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  label?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string } | string;
}

interface ModelsResponse {
  data?: Array<{ id?: string }>;
}

function looksLikeResponseFormatRejection(body: string): boolean {
  return /response_format|json_schema|json_object|structured/i.test(body);
}

export function createOpenAiCompatibleProvider(config: OpenAiCompatibleConfig): Provider {
  const label = config.label ?? 'OpenAI-compatible provider';
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey}`,
  };

  async function sendJson(
    path: string,
    requestBody: unknown,
    signal?: AbortSignal,
  ): Promise<{ status: number; body: string }> {
    const request = httpRequest({
      method: 'POST',
      url: `${baseUrl}${path}`,
      headers,
      body: JSON.stringify(requestBody),
      timeoutMs: 180_000,
    });
    return signal ? withAbort(request, signal) : request;
  }

  return {
    id: 'openai-compatible',
    label,

    async listModels(): Promise<ModelInfo[]> {
      const response = await httpRequest({
        method: 'GET',
        url: `${baseUrl}/models`,
        headers: { Authorization: `Bearer ${config.apiKey}` },
        timeoutMs: 15_000,
      });

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError(label, response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<ModelsResponse>(response.body, label);
      return (parsed.data ?? [])
        .filter((item): item is { id: string } => typeof item.id === 'string' && !!item.id)
        .map((item) => ({ id: item.id, label: item.id }));
    },

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      const baseBody: Record<string, unknown> = {
        model: config.model,
        messages: request.messages,
        temperature: request.temperature,
        max_tokens: request.maxTokens,
      };

      const bodyWithSchema: Record<string, unknown> = {
        ...baseBody,
        ...(request.jsonSchema
          ? {
              response_format: {
                type: 'json_schema',
                json_schema: { name: 'response', schema: request.jsonSchema },
              },
            }
          : {}),
      };

      let response = await sendJson('/chat/completions', bodyWithSchema, request.signal);

      // Some OpenAI-compatible servers don't support json_schema. Try json_object once.
      if (
        request.jsonSchema &&
        (response.status === 400 || response.status === 422) &&
        looksLikeResponseFormatRejection(response.body)
      ) {
        const bodyWithJsonObject = {
          ...baseBody,
          response_format: { type: 'json_object' },
        };
        response = await sendJson('/chat/completions', bodyWithJsonObject, request.signal);
      }

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError(label, response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<ChatCompletionResponse>(response.body, label);
      const text = parsed.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || text.length === 0) {
        throw new Error(`${label} returned an empty response.`);
      }

      return {
        text,
        usage: {
          inputTokens: parsed.usage?.prompt_tokens,
          outputTokens: parsed.usage?.completion_tokens,
        },
      };
    },
  };
}
