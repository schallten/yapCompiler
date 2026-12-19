import type {
  CompletionRequest,
  CompletionResult,
  ModelInfo,
  Provider,
} from '../../core/ports';
import { httpRequest, withAbort } from '../net/http';
import { parseJsonBody, providerHttpError } from './helpers';

export interface GeminiConfig {
  baseUrl?: string;
  apiKey: string;
  model: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

interface GeminiModelsResponse {
  models?: Array<{
    name?: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
}

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  '$schema',
  '$id',
  '$ref',
  'additionalProperties',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'default',
  'examples',
  'title',
  'definitions',
]);

/** Gemini's responseSchema is a subset of JSON Schema; strip fields it rejects. */
function sanitizeGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map((item) => sanitizeGeminiSchema(item));
  }

  if (typeof schema !== 'object' || schema === null) {
    return schema;
  }

  const input = schema as Record<string, unknown>;
  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    if (UNSUPPORTED_SCHEMA_KEYS.has(key)) continue;

    if (key === 'properties' && typeof value === 'object' && value !== null) {
      const cleanedProperties: Record<string, unknown> = {};
      for (const [propertyName, propertySchema] of Object.entries(
        value as Record<string, unknown>,
      )) {
        cleanedProperties[propertyName] = sanitizeGeminiSchema(propertySchema);
      }
      output[key] = cleanedProperties;
      continue;
    }

    output[key] = sanitizeGeminiSchema(value);
  }

  return output;
}

export function createGeminiProvider(config: GeminiConfig): Provider {
  const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    'x-goog-api-key': config.apiKey,
  };

  return {
    id: 'gemini',
    label: 'Gemini',

    async listModels(): Promise<ModelInfo[]> {
      const response = await httpRequest({
        method: 'GET',
        url: `${baseUrl}/models`,
        headers,
        timeoutMs: 15_000,
      });

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Gemini', response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<GeminiModelsResponse>(response.body, 'Gemini');
      const models: ModelInfo[] = [];
      for (const item of parsed.models ?? []) {
        if (typeof item.name !== 'string') continue;
        const methods = item.supportedGenerationMethods ?? [];
        if (methods.length > 0 && !methods.includes('generateContent')) continue;
        const id = item.name.replace(/^models\//, '');
        models.push({ id, label: item.displayName ?? id });
      }
      return models;
    },

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      const systemText = request.messages
        .filter((message) => message.role === 'system')
        .map((message) => message.content)
        .join('\n\n');

      const contents = request.messages
        .filter((message) => message.role !== 'system')
        .map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        }));

      const generationConfig: Record<string, unknown> = {
        temperature: request.temperature,
        maxOutputTokens: request.maxTokens,
      };

      if (request.jsonSchema) {
        generationConfig.responseMimeType = 'application/json';
        generationConfig.responseSchema = sanitizeGeminiSchema(request.jsonSchema);
      }

      const requestBody: Record<string, unknown> = {
        contents,
        generationConfig,
      };

      if (systemText) {
        requestBody.systemInstruction = { parts: [{ text: systemText }] };
      }

      const response = await withAbort(
        httpRequest({
          method: 'POST',
          url: `${baseUrl}/models/${encodeURIComponent(config.model)}:generateContent`,
          headers,
          body: JSON.stringify(requestBody),
          timeoutMs: 180_000,
        }),
        request.signal,
      );

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Gemini', response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<GeminiResponse>(response.body, 'Gemini');
      const candidate = parsed.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .map((part) => part.text ?? '')
        .join('');

      if (!text) {
        const blockReason = parsed.promptFeedback?.blockReason;
        if (blockReason) {
          throw new Error(`Gemini blocked the request (${blockReason}).`);
        }
        if (candidate?.finishReason) {
          throw new Error(`Gemini returned no text (${candidate.finishReason}).`);
        }
        throw new Error('Gemini returned an empty response.');
      }

      return {
        text,
        usage: {
          inputTokens: parsed.usageMetadata?.promptTokenCount,
          outputTokens: parsed.usageMetadata?.candidatesTokenCount,
        },
      };
    },
  };
}
