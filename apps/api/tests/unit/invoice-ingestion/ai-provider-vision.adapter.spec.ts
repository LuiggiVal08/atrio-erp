import { AIProviderResolver } from '../../../src/core/ai-providers/application/ai-provider.resolver';
import {
  AiCapabilityUnsupportedError,
  AiInvalidChatInputError,
  AiNotConfiguredError,
  AiProviderError,
} from '../../../src/core/ai-providers/domain/ai-errors';
import {
  AIProvider,
  AIVisionResult,
} from '../../../src/core/ai-providers/domain/ai-provider.interface';
import { AIProviderVisionAdapter } from '../../../src/modules/invoice-ingestion/infrastructure/ai-provider-vision.adapter';

const TENANT_ID = '018f3c1e-8f2b-7c0a-9b1c-2d3e4f5a6b7c';

const VISION_RESULT: AIVisionResult = {
  text: '',
  model: 'test-model',
  provider: 'openai-compatible',
  usage: { promptTokens: 10, completionTokens: 20, totalTokens: 30 },
};

const INVOICE_JSON = {
  supplier: { name: 'ACME, C.A.', taxId: 'J-12345678', extra: 'kept' },
  invoice: { invoiceNumber: 'F-001', issueDate: '2026-12-01', currency: 'USD' },
  totals: { subtotal: 100, taxAmount: 16, total: 116 },
  lines: [{ description: 'Producto', quantity: 2, unitPrice: 50, lineTotal: 100 }],
  notes: 'free-form extra field',
};

const makeAdapter = (
  vision: jest.Mock = jest
    .fn()
    .mockResolvedValue({ ...VISION_RESULT, text: JSON.stringify(INVOICE_JSON) }),
  resolve: jest.Mock = jest.fn().mockResolvedValue({
    config: { provider: 'openai-compatible' },
    chat: jest.fn(),
    vision,
  } as unknown as AIProvider),
) => {
  const adapter = new AIProviderVisionAdapter({ resolve } as unknown as AIProviderResolver);
  return { adapter, vision, resolve };
};

const baseInput = {
  buffer: Buffer.from('%PDF-1.4'),
  mimeType: 'application/pdf',
  filename: 'factura.pdf',
};

describe('AIProviderVisionAdapter', () => {
  it('resolves the vision capability for the tenant and returns validated fields', async () => {
    const { adapter, resolve, vision } = makeAdapter();

    const result = await adapter.extract({ ...baseInput, tenantId: TENANT_ID });

    expect(resolve).toHaveBeenCalledWith(TENANT_ID, 'vision');
    expect(vision).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'application/pdf', filename: 'factura.pdf' }),
    );
    expect(result.provider).toBe('openai-compatible');
    expect(result.model).toBe('test-model');
    expect(result.confidence).toBe(0.9);
    expect(result.fields).toMatchObject({
      supplier: { name: 'ACME, C.A.' },
      totals: { total: 116 },
    });
  });

  it('resolves without tenant for legacy callers (platform default)', async () => {
    const { adapter, resolve } = makeAdapter();

    await adapter.extract(baseInput);

    expect(resolve).toHaveBeenCalledWith(undefined, 'vision');
  });

  it('validates a RECEIPT extraction against the receipt schema', async () => {
    const { adapter } = makeAdapter(
      jest.fn().mockResolvedValue({
        ...VISION_RESULT,
        usage: undefined,
        text: JSON.stringify({
          supplier: { name: 'Bodegón' },
          totals: { total: 12.5 },
          currency: 'VES',
          issuedAt: '2026-12-25',
        }),
      }),
    );

    const result = await adapter.extract({ ...baseInput, sourceType: 'RECEIPT' });

    expect(result.confidence).toBe(0.6);
    expect(result.fields).toMatchObject({ supplier: { name: 'Bodegón' }, totals: { total: 12.5 } });
  });

  it('preserves extra fields in the raw extraction', async () => {
    const { adapter } = makeAdapter();

    const result = await adapter.extract({ ...baseInput, tenantId: TENANT_ID });

    expect(result.fields).toHaveProperty('notes', 'free-form extra field');
    expect((result.fields.supplier as Record<string, unknown>).extra).toBe('kept');
  });

  it('strips markdown fences before parsing', async () => {
    const { adapter } = makeAdapter(
      jest.fn().mockResolvedValue({
        ...VISION_RESULT,
        text: '```json\n' + JSON.stringify(INVOICE_JSON) + '\n```',
      }),
    );

    const result = await adapter.extract({ ...baseInput, tenantId: TENANT_ID });

    expect(result.fields).toMatchObject({ invoice: { invoiceNumber: 'F-001' } });
  });

  it('throws AiProviderError on invalid JSON (non-PII message)', async () => {
    const { adapter, resolve } = makeAdapter(
      jest.fn().mockResolvedValue({ ...VISION_RESULT, text: 'not json at all' }),
    );

    await expect(adapter.extract({ ...baseInput, tenantId: TENANT_ID })).rejects.toBeInstanceOf(
      AiProviderError,
    );
    await expect(adapter.extract({ ...baseInput, tenantId: TENANT_ID })).rejects.not.toThrow(
      /not json at all/,
    );
    expect(resolve).toHaveBeenCalled();
  });

  it('throws AiProviderError when the INVOICE schema fails (missing required fields)', async () => {
    const { adapter } = makeAdapter(
      jest.fn().mockResolvedValue({
        ...VISION_RESULT,
        text: JSON.stringify({ supplier: { name: 'ACME' } }),
      }),
    );

    await expect(adapter.extract({ ...baseInput, tenantId: TENANT_ID })).rejects.toThrow(
      AiProviderError,
    );
  });

  it('throws AiInvalidChatInputError for oversized buffers without resolving a provider', async () => {
    const { adapter, resolve } = makeAdapter();

    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0);

    await expect(
      adapter.extract({ ...baseInput, buffer: big, tenantId: TENANT_ID }),
    ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('throws AiInvalidChatInputError for unsupported mime types', async () => {
    const { adapter, resolve } = makeAdapter();

    await expect(
      adapter.extract({ ...baseInput, mimeType: 'text/plain', tenantId: TENANT_ID }),
    ).rejects.toBeInstanceOf(AiInvalidChatInputError);
    expect(resolve).not.toHaveBeenCalled();
  });

  it.each([
    [new AiNotConfiguredError(), AiNotConfiguredError],
    [
      new AiCapabilityUnsupportedError('openai-compatible', 'vision', TENANT_ID),
      AiCapabilityUnsupportedError,
    ],
  ])('propagates %s untouched from the resolver', async (resolverError, errorClass) => {
    const { adapter } = makeAdapter(jest.fn(), jest.fn().mockRejectedValue(resolverError));

    await expect(adapter.extract({ ...baseInput, tenantId: TENANT_ID })).rejects.toBeInstanceOf(
      errorClass,
    );
  });
});
