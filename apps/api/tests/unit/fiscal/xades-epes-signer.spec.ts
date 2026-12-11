import { generateKeyPairSync, createHash } from 'node:crypto';
import { XadesEpesSigner } from '@/modules/fiscal/infrastructure/drivers/dian/xades-epes-signer';

function makeCertAndKey() {
  // Self-signed cert via openssl-like fallback isn't available; use node keypair and a minimal PEM cert approach by signing CSR not trivial.
  // Instead generate key and create a fake cert using X509Certificate is not possible. We'll create via openssl command.
  return null;
}

describe('XadesEpesSigner', () => {
  it('injects ds:Signature into unsigned invoice xml', async () => {
    const { execSync } = await import('node:child_process');
    const tmp = `/tmp/dian-test-${Date.now()}`;
    execSync(`mkdir -p ${tmp}`);
    execSync(
      `openssl req -x509 -newkey rsa:2048 -keyout ${tmp}/key.pem -out ${tmp}/cert.pem -days 1 -nodes -subj "/CN=Test" 2>/dev/null`,
    );
    const fs = await import('node:fs');
    const certPem = fs.readFileSync(`${tmp}/cert.pem`, 'utf8');
    const keyPem = fs.readFileSync(`${tmp}/key.pem`, 'utf8');

    const signer = new XadesEpesSigner({
      certificatePem: certPem,
      privateKeyPem: keyPem,
      policyId: 'https://facturaelectronica.dian.gov.co/politicadefirma/v2/politicadefirmav2.pdf',
      policyHash: 'dummyhash',
    });

    const xml = '<?xml version="1.0"?><Invoice><cbc:ID>1</cbc:ID></Invoice>';
    const result = await signer.signXml(xml);

    expect(result.signedXml).toContain('<ds:Signature');
    expect(result.signedXml).toContain('<ds:SignatureValue>');
    expect(result.signedXml).toContain('<ds:X509Certificate>');
    expect(result.signedXml).toContain('<etsi:SignedProperties');
    expect(result.signatureDigest).toMatch(/^[A-Za-z0-9+/=]+$/);
  });
});
