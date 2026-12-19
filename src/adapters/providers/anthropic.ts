import type {
  CompletionRequest,
  CompletionResult,
  ModelInfo,
  Provider,
} from '../../core/ports';
import { httpRequest, withAbort } from '../net/http';
import { parseJsonBody, providerHttpError } from './helpers';

export interface AnthropicConfig {
  baseUrl?: string;
  apiKey: string;
  model: string;
}

interface AnthropicResponse {
  content?: Array<{
    type?: string;
    text?: string;
    input?: unknown;
  }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface AnthropicModelsResponse {
  data?: Array<{ id?: string; display_name?: string }>;
}

const DEFAULT_BASE_URL = 'https://api.anthropic.com';

export function createAnthropicProvider(config: AnthropicConfig): Provider {
  const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': config.apiKey,
    'anthropic-version': '2023-06-01',
  };

  return {
    id: 'anthropic',
    label: 'Anthropic',

    async listModels(): Promise<ModelInfo[]> {
      const response = await httpRequest({
        method: 'GET',
        url: `${baseUrl}/v1/models`,
        headers,
        timeoutMs: 15_000,
      });

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Anthropic', response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<AnthropicModelsResponse>(response.body, 'Anthropic');
      return (parsed.data ?? [])
        .filter((item): item is { id: string; display_name?: string } => typeof item.id === 'string')
        .map((item) => ({ id: item.id, label: item.display_name ?? item.id }));
    },

    async complete(request: CompletionRequest): Promise<CompletionResult> {
      const systemText = request.messages
        .filter((message) => message.role === 'system')
        .map((message) => message.content)
        .join('\n\n');

      const conversation = request.messages
        .filter((message) => message.role !== 'system')
        .map((message) => ({
          role: message.role === 'assistant' ? 'assistant' : 'user',
          content: message.content,
        }));

      const requestBody: Record<string, unknown> = {
        model: config.model,
        max_tokens: Math.max(1, request.maxTokens),
        temperature: request.temperature,
        messages: conversation,
      };

      if (systemText) {
        requestBody.system = systemText;
      }

      if (request.jsonSchema) {
        requestBody.tools = [
          {
            name: 'respond',
            description: 'Return the structured JSON result for this stage.',
            input_schema: request.jsonSchema,
          },
        ];
        requestBody.tool_choice = { type: 'tool', name: 'respond' };
      }

      const response = await withAbort(
        httpRequest({
          method: 'POST',
          url: `${baseUrl}/v1/messages`,
          headers,
          body: JSON.stringify(requestBody),
          timeoutMs: 180_000,
        }),
        request.signal,
      );

      if (response.status < 200 || response.status >= 300) {
        throw providerHttpError('Anthropic', response.status, response.body, config.apiKey);
      }

      const parsed = parseJsonBody<AnthropicResponse>(response.body, 'Anthropic');
      const contentBlocks = parsed.content ?? [];

      if (request.jsonSchema) {
        const toolBlock = contentBlocks.find(
          (block) => block.type === 'tool_use' && block.input !== undefined,
        );
        if (toolBlock) {
          const toolText = JSON.stringify(toolBlock.input);
          return {
            text: toolText,
            usage: {
              inputTokens: parsed.usage?.input_tokens,
              outputTokens: parsed.usage?.output_tokens,
            },
          };
        }
      }

      const text = contentBlocks
        .filter((block) => block.type === 'text' || typeof block.text === 'string')
        .map((block) => block.text ?? '')
        .join('');

      if (!text) {
        throw new Error('Anthropic returned an empty response.');
      }

      return {
        text,
        usage: {
          inputTokens: parsed.usage?.input_tokens,
          outputTokens: parsed.usage?.output_tokens,
        },
      };
    },
  };
}
