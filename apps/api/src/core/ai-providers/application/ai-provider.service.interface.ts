import {
  AIProvider,
  AIChatInput,
  AIChatResult,
  AIVisionInput,
  AIVisionResult,
} from '../domain/ai-provider.interface';

export interface AIProviderService {
  getProvider(): AIProvider;
  chat(input: AIChatInput): Promise<AIChatResult>;
  vision(input: AIVisionInput): Promise<AIVisionResult>;
}
