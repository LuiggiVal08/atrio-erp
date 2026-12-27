import { getPromptTemplate } from '../../../src/core/ai-providers/application/prompt-templates/prompt-templates';

describe('PromptTemplates', () => {
  it('resolves reports-summary template correctly', () => {
    const template = getPromptTemplate('reports-summary', 1);
    expect(template).not.toBeNull();
    expect(template?.key).toBe('reports-summary');
    expect(template?.version).toBe(1);
    expect(template?.system).toContain('asistente de análisis de Atrio ERP');
    expect(template?.temperature).toBe(0.2);
    expect(template?.maxTokens).toBe(512);
  });
});
