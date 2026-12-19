export type ProviderId = 'ollama' | 'openai-compatible' | 'anthropic' | 'gemini';

export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelInfo {
  id: string;
  label?: string;
}

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface CompletionRequest {
  messages: Message[];
  jsonSchema?: Record<string, unknown>;
  temperature: number;
  maxTokens: number;
  signal: AbortSignal;
}

export interface CompletionResult {
  text: string;
  usage?: Usage;
}

/**
 * The one interface every model provider adapter implements.
 * The core pipeline depends on this port, never on a concrete provider.
 */
export interface Provider {
  id: ProviderId;
  label: string;
  listModels(): Promise<ModelInfo[]>;
  complete(request: CompletionRequest): Promise<CompletionResult>;
}

/** The provider returned unusable output even after the repair retry. */
export class ModelOutputError extends Error {
  rawText: string;
  stage: string;

  constructor(stage: string, message: string, rawText: string) {
    super(message);
    this.name = 'ModelOutputError';
    this.stage = stage;
    this.rawText = rawText;
  }
}

export class EmptyInputError extends Error {
  constructor() {
    super('Type a request before compiling.');
    this.name = 'EmptyInputError';
  }
}

export class AbortedError extends Error {
  constructor() {
    super('Compilation cancelled.');
    this.name = 'AbortedError';
  }
}
