import { getPromptTemplate } from '@/core/ai-providers/application/prompt-templates/prompt-templates';

describe('PromptTemplates', () => {
  it('resolves INVENTORY_ENRICH_V1 template correctly', () => {
    const template = getPromptTemplate('inventory-enrich', 1);
    expect(template).not.toBeNull();
    expect(template?.key).toBe('inventory-enrich');
    expect(template?.version).toBe(1);
    expect(template?.system).toContain('inventarios');
    expect(template?.system).toContain('JSON');
  });

  it('resolves latest version when version is omitted', () => {
    const template = getPromptTemplate('inventory-enrich');
    expect(template).not.toBeNull();
    expect(template?.key).toBe('inventory-enrich');
    expect(template?.version).toBe(1);
  });
});
