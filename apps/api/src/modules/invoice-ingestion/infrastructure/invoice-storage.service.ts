import { Injectable } from '@nestjs/common';
import * as Minio from 'minio';

@Injectable()
export class InvoiceStorageService {
  private readonly client: Minio.Client;
  private readonly signingClient: Minio.Client;
  private readonly bucketPrefix = 'invoice-ingest';

  constructor() {
    const clientOptions = {
      port: parseInt(process.env.MINIO_PORT || '9000', 10),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ACCESS_KEY || 'atrio_reportes',
      secretKey: process.env.MINIO_SECRET_KEY || 'minio_dev_pass',
    };
    this.client = new Minio.Client({
      ...clientOptions,
      endPoint: process.env.MINIO_ENDPOINT || 'localhost',
    });
    this.signingClient = new Minio.Client({
      ...clientOptions,
      endPoint: process.env.MINIO_PUBLIC_ENDPOINT || process.env.MINIO_ENDPOINT || 'localhost',
      port: parseInt(process.env.MINIO_PUBLIC_PORT || process.env.MINIO_PORT || '9000', 10),
      useSSL: process.env.MINIO_PUBLIC_USE_SSL === 'true' || process.env.MINIO_USE_SSL === 'true',
      region: 'us-east-1',
    });
  }

  private bucketName(tenantId: string): string {
    return `${this.bucketPrefix}-${tenantId}`;
  }

  async ensureBucket(tenantId: string): Promise<void> {
    const name = this.bucketName(tenantId);
    const exists = await this.client.bucketExists(name);
    if (!exists) {
      await this.client.makeBucket(name, 'us-east-1');
    }
  }

  async upload(
    tenantId: string,
    key: string,
    buffer: Buffer,
    metadata?: { 'Content-Type'?: string },
  ): Promise<string> {
    await this.ensureBucket(tenantId);
    await this.client.putObject(this.bucketName(tenantId), key, buffer, undefined, metadata);
    return key;
  }

  async download(tenantId: string, key: string): Promise<Buffer> {
    const stream = await this.client.getObject(this.bucketName(tenantId), key);
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  async getSignedUrl(tenantId: string, key: string): Promise<string> {
    await this.ensureBucket(tenantId);
    return this.signingClient.presignedGetObject(this.bucketName(tenantId), key, 60 * 60);
  }

  async delete(tenantId: string, key: string): Promise<void> {
    await this.client.removeObject(this.bucketName(tenantId), key);
  }
}
