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

  it('resolves CONTACT_DRAFT_V1 template correctly', () => {
    const template = getPromptTemplate('contact-draft', 1);
    expect(template).not.toBeNull();
    expect(template?.key).toBe('contact-draft');
    expect(template?.version).toBe(1);
    expect(template?.system).toContain('redacción comercial');
    expect(template?.system).toContain('revisar y confirmar');
  });

  it('resolves PURCHASING_CATEGORIZE_V1 template correctly', () => {
    const template = getPromptTemplate('purchasing-categorize', 1);
    expect(template).not.toBeNull();
    expect(template?.key).toBe('purchasing-categorize');
    expect(template?.version).toBe(1);
    expect(template?.system).toContain('compras y fiscalidad');
    expect(template?.system).toContain('lista blanca');
  });

  it('resolves REPORTS_SUMMARY_V1 template correctly', () => {
    const template = getPromptTemplate('reports-summary', 1);
    expect(template).not.toBeNull();
    expect(template?.key).toBe('reports-summary');
    expect(template?.version).toBe(1);
    expect(template?.system).toContain('asistente de análisis de Atrio ERP');
    expect(template?.temperature).toBe(0.2);
    expect(template?.maxTokens).toBe(512);
  });

  it('resolves latest version when version is omitted', () => {
    const template = getPromptTemplate('inventory-enrich');
    expect(template).not.toBeNull();
    expect(template?.key).toBe('inventory-enrich');
    expect(template?.version).toBe(1);
  });
});
