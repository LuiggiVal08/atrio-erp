export const AI_PROVIDER = 'AI_PROVIDER';

export interface AIProviderConfig {
  provider: 'openai-compatible' | 'google' | 'vertex';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  projectId?: string;        // Vertex: GCP project
  location?: string;         // Vertex: region (us-central1, etc.)
  credentials?: string;      // Vertex: JSON credentials (base64 o raw)
}

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIChatInput {
  messages: AIMessage[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
}

export interface AIChatResult {
  content: string;
  model: string;
  provider: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

export interface AIVisionInput {
  buffer: Buffer;
  mimeType: string;
  filename: string;
}

export interface AIVisionResult {
  text: string;
  model: string;
  provider: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

export interface AIProvider {
  readonly config: AIProviderConfig;
  chat(input: AIChatInput): Promise<AIChatResult>;
  vision(input: AIVisionInput): Promise<AIVisionResult>;
}
