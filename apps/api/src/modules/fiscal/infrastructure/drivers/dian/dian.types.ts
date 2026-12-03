export type DianEnvironment = '1' | '2';

export interface DianConfig {
  technicalKey: string;
  profileExecutionId: DianEnvironment;
  softwareId?: string;
  softwarePin?: string;
  qrBaseUrl: string;
  endpointUrl: string;
  testSetId?: string;
  certificatePem?: string;
  privateKeyPem?: string;
  privateKeyPassphrase?: string;
}

export interface DianSignResult {
  signedXml: string;
  signatureDigest?: string;
}

export interface DianSigner {
  signXml(unsignedXml: string): Promise<DianSignResult>;
}
