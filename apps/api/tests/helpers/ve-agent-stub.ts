import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

export interface VeAgentStubOptions {
  serial?: string;
  failStatus?: number;
  failBody?: Record<string, unknown>;
  conflictStatus?: number;
  conflictBody?: Record<string, unknown> | ((body: unknown) => Record<string, unknown>);
}

export interface VeAgentStubRequest {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export async function startVeAgentStub(options: VeAgentStubOptions = {}) {
  const requests: VeAgentStubRequest[] = [];
  const responses = new Map<string, Record<string, unknown>>();
  const serial = options.serial ?? 'Z1B8099999';

  const server = createServer((req, res) => {
    void handleVeAgentRequest(req, res);
  });

  async function handleVeAgentRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readBody(req);
    requests.push({
      method: req.method ?? 'GET',
      path: req.url ?? '/',
      headers: req.headers,
      body,
    });

    if (req.method === 'GET' && req.url === '/v1/health') {
      return json(res, 200, {
        status: 'ready',
        printerSerial: serial,
        firmware: 'TFHKA-SIM-2.1',
        paperStatus: 'ok',
        pendingZReport: false,
      });
    }

    if (req.method === 'POST' && req.url === '/v1/fiscal/documents') {
      const idempotencyKey = String(req.headers['x-idempotency-key'] ?? '');
      if (responses.has(idempotencyKey)) {
        const conflictStatus = options.conflictStatus ?? 200;
        const conflictBody =
          typeof options.conflictBody === 'function'
            ? options.conflictBody(body)
            : (options.conflictBody ?? responses.get(idempotencyKey));
        return json(res, conflictStatus, conflictBody);
      }
      if (options.failStatus) {
        return json(res, options.failStatus, options.failBody ?? { error: 'failed' });
      }
      const response = {
        status: 'AUTHORIZED',
        printerSerial: serial,
        fiscalDocumentNumber: '00004512',
        controlNumber: '00-00004512',
        zReportNumber: '0142',
        printedAt: '2026-11-30T08:50:03-04:00',
        rawPrinterFrame: `ACK|${serial}|00004512|20261130085003`,
      };
      responses.set(idempotencyKey, response);
      return json(res, 200, response);
    }

    return json(res, 404, { error: 'not found' });
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Stub server address unavailable');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    async close() {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  if (chunks.length === 0) return undefined;
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
