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

interface ChatContentPart {
  type?: string;
  text?: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    finish_reason?: string | null;
    message?: {
      content?: string | Array<ChatContentPart> | null;
      refusal?: string | null;
      reasoning?: string | null;
    };
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: { message?: string } | string;
}

function extractMessageText(content: string | Array<ChatContentPart> | null | undefined): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function describeEmptyResponse(parsed: ChatCompletionResponse): string {
  const choice = parsed.choices?.[0];
  const details: string[] = [];
  if (choice?.finish_reason) details.push(`finish reason: ${choice.finish_reason}`);
  if (choice?.message?.refusal) details.push(`refusal: ${choice.message.refusal}`);
  if (choice?.message?.reasoning) {
    details.push('the model only returned reasoning text and no answer');
  }
  const errorValue = parsed.error;
  if (typeof errorValue === 'string') details.push(errorValue);
  else if (errorValue && typeof errorValue.message === 'string') details.push(errorValue.message);
  return details.length > 0 ? ` (${details.join('; ')})` : '';
}

interface ModelsResponse {
  data?: Array<{ id?: string }>;
}

function looksLikeResponseFormatRejection(body: string): boolean {
  return /response_format|json_schema|json_object|structured/i.test(body);
}

function looksLikeReasoningRejection(body: string): boolean {
  return /reasoning/i.test(body) && /(mandatory|not supported|unsupported|invalid|cannot|reject)/i.test(body);
}

function buildCompletionBody(
  base: Record<string, unknown>,
  jsonSchema: Record<string, unknown> | undefined,
  jsonObjectOnly = false,
): Record<string, unknown> {
  if (!jsonSchema) return base;
  if (jsonObjectOnly) {
    return { ...base, response_format: { type: 'json_object' } };
  }
  return {
    ...base,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'response', schema: jsonSchema },
    },
  };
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
      const isOpenRouter = /openrouter\.ai/i.test(baseUrl);
      const baseBody: Record<string, unknown> = {
        model: config.model,
        messages: request.messages,
        temperature: request.temperature,
        max_tokens: request.maxTokens,
      };

      // OpenRouter models can reason before answering. Ask for no reasoning so the
      // output budget goes to the JSON answer. Some models force reasoning, so we
      // retry without this field if the request is rejected.
      let activeBase: Record<string, unknown> = isOpenRouter
        ? { ...baseBody, reasoning: { effort: 'none' } }
        : baseBody;

      let response = await sendJson(
        '/chat/completions',
        buildCompletionBody(activeBase, request.jsonSchema),
        request.signal,
      );

      if (
        isOpenRouter &&
        (response.status === 400 || response.status === 422) &&
        looksLikeReasoningRejection(response.body)
      ) {
        activeBase = baseBody;
        response = await sendJson(
          '/chat/completions',
          buildCompletionBody(activeBase, request.jsonSchema),
          request.signal,
        );
      }

      let useJsonObjectFallback = false;

      // Some OpenAI-compatible servers don't support json_schema. Try json_object once.
      if (
        request.jsonSchema &&
        (response.status === 400 || response.status === 422) &&
        looksLikeResponseFormatRejection(response.body)
      ) {
        response = await sendJson(
          '/chat/completions',
          buildCompletionBody(activeBase, request.jsonSchema, true),
          request.signal,
        );
        useJsonObjectFallback = true;
      }

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError(label, response.status, response.body, config.apiKey);
      }

      let parsed = parseJsonBody<ChatCompletionResponse>(response.body, label);
      if (parsed.error) {
        const detail = describeEmptyResponse(parsed).replace(/^ \(|\)$/g, '');
        throw new Error(`${label} error: ${detail || 'request failed'}`);
      }

      let text = extractMessageText(parsed.choices?.[0]?.message?.content);

      // Reasoning models can spend every output token on reasoning and return no text.
      // Retry once with a larger output budget before failing.
      if (!text && parsed.choices?.[0]?.finish_reason === 'length' && request.maxTokens < 4096) {
        const largerBody: Record<string, unknown> = {
          ...buildCompletionBody(activeBase, request.jsonSchema, useJsonObjectFallback),
          max_tokens: Math.min(4096, request.maxTokens * 3),
        };
        response = await sendJson('/chat/completions', largerBody, request.signal);
        if (response.status >= 200 && response.status < 300) {
          parsed = parseJsonBody<ChatCompletionResponse>(response.body, label);
          text = extractMessageText(parsed.choices?.[0]?.message?.content);
        }
      }

      if (!text) {
        throw new Error(
          `${label} returned an empty response${describeEmptyResponse(parsed)}. Try a non-reasoning model, or raise the token limit.`,
        );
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
