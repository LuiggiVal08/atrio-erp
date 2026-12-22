import { OpenAiCompatibleVisionAdapter } from '../../../src/modules/invoice-ingestion/infrastructure/openai-compatible-vision.adapter';

const originalFetch = global.fetch;

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('OpenAiCompatibleVisionAdapter', () => {
  let adapter: OpenAiCompatibleVisionAdapter;

  beforeEach(() => {
    adapter = new OpenAiCompatibleVisionAdapter();
    process.env.AI_VISION_BASE_URL = 'https://vision.local/v1/';
    process.env.AI_VISION_API_KEY = 'test-key';
    process.env.AI_VISION_MODEL = 'nemotron-3.5-super-vl';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.AI_VISION_BASE_URL;
    delete process.env.AI_VISION_API_KEY;
    delete process.env.AI_VISION_MODEL;
  });

  const input = {
    buffer: Buffer.from('%PDF'),
    mimeType: 'application/pdf',
    filename: 'factura.pdf',
  };

  it('posts a data URI and parses fenced JSON responses', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({
        choices: [
          {
            message: {
              content:
                '```json\n{"supplier":{"name":"ACME"},"totals":{"total":116},"confidence":1.7}\n```',
            },
          },
        ],
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.extract(input);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://vision.local/v1/chat/completions');
    expect((init as any).headers.Authorization).toBe('Bearer test-key');
    const body = JSON.parse((init as any).body);
    expect(body.model).toBe('nemotron-3.5-super-vl');
    expect(body.messages[1].content[1].image_url.url).toBe('data:application/pdf;base64,JVBERg==');

    expect(result.provider).toBe('openai-compatible');
    expect(result.model).toBe('nemotron-3.5-super-vl');
    expect(result.confidence).toBe(1);
    expect(result.fields).toMatchObject({ supplier: { name: 'ACME' } });
  });

  it('throws when the provider responds with an error status', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(jsonResponse({ error: 'boom' }, false, 502)) as unknown as typeof fetch;

    await expect(adapter.extract(input)).rejects.toThrow(/502/);
  });

  it('throws when the provider returns no content', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(jsonResponse({ choices: [] })) as unknown as typeof fetch;

    await expect(adapter.extract(input)).rejects.toThrow(/empty response/);
  });

  it('throws when the content is not valid JSON', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({ choices: [{ message: { content: 'not json at all' } }] }),
      ) as unknown as typeof fetch;

    await expect(adapter.extract(input)).rejects.toThrow(/invalid JSON/);
  });

  it('requires AI_VISION_BASE_URL to be configured', async () => {
    delete process.env.AI_VISION_BASE_URL;
    await expect(adapter.extract(input)).rejects.toThrow(/AI_VISION_BASE_URL/);
  });
});
