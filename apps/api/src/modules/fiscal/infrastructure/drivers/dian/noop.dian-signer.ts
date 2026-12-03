import type { DianSigner, DianSignResult } from './dian.types';

export class NoopDianSigner implements DianSigner {
  async signXml(unsignedXml: string): Promise<DianSignResult> {
    return { signedXml: unsignedXml };
  }
}
