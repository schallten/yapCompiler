import type {
  CompletionRequest,
  CompletionResult,
  ModelInfo,
  Provider,
} from '../../core/ports';
import { httpRequest, withAbort } from '../net/http';
import { DEFAULT_OLLAMA_URL } from './config';
import { parseJsonBody, providerHttpError } from './helpers';

export interface OllamaConfig {
  baseUrl?: string;
  model: string;
}

interface OllamaTagsResponse {
  models?: Array<{ name?: string }>;
}

interface OllamaChatResponse {
  message?: { content?: string };
  error?: string;
  prompt_eval_count?: number;
  eval_count?: number;
}

export function createOllamaProvider(config: OllamaConfig): Provider {
  const baseUrl = (config.baseUrl || DEFAULT_OLLAMA_URL).replace(/\/+$/, '');

  return {
    id: 'ollama',
    label: 'Ollama',

    async listModels(): Promise<ModelInfo[]> {
      const response = await httpRequest({
        method: 'GET',
        url: `${baseUrl}/api/tags`,
        timeoutMs: 15_000,
      });

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Ollama', response.status, response.body);
      }

      const parsed = parseJsonBody<OllamaTagsResponse>(response.body, 'Ollama');
      const models: ModelInfo[] = [];
      for (const item of parsed.models ?? []) {
        if (typeof item.name === 'string' && item.name) {
          models.push({ id: item.name, label: item.name });
        }
      }
      return models;
    },

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      const requestBody = {
        model: config.model,
        messages: request.messages,
        stream: false,
        options: {
          temperature: request.temperature,
          num_predict: request.maxTokens,
        },
        ...(request.jsonSchema ? { format: request.jsonSchema } : {}),
      };

      const response = await withAbort(
        httpRequest({
          method: 'POST',
          url: `${baseUrl}/api/chat`,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
          timeoutMs: 300_000,
        }),
        request.signal,
      );

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Ollama', response.status, response.body);
      }

      const parsed = parseJsonBody<OllamaChatResponse>(response.body, 'Ollama');
      if (parsed.error) {
        throw new Error(`Ollama error: ${parsed.error}`);
      }

      const text = parsed.message?.content;
      if (typeof text !== 'string' || text.length === 0) {
        throw new Error('Ollama returned an empty response.');
      }

      return {
        text,
        usage: {
          inputTokens: parsed.prompt_eval_count,
          outputTokens: parsed.eval_count,
        },
      };
    },
  };
}
