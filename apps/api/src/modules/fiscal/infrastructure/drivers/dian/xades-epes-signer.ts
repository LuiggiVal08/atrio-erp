import { createHash, createSign, X509Certificate } from 'node:crypto';

import type { DianSigner, DianSignResult } from './dian.types';

export interface XadesEpesSignerOptions {
  certificatePem: string;
  privateKeyPem: string;
  privateKeyPassphrase?: string;
  policyId?: string;
  policyHash?: string;
  policyHashAlgorithm?: string;
}

function sha256Base64(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('base64');
}

function canonicalizeSimple(xml: string): string {
  return xml.replace(/>\s+</g, '><').trim();
}

function extractTag(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<${tag}[^>]*>[\\s\\S]*?<\\/${tag}>`));
  return m ? m[0] : null;
}

export class XadesEpesSigner implements DianSigner {
  constructor(private readonly options: XadesEpesSignerOptions) {}

  async signXml(unsignedXml: string): Promise<DianSignResult> {
    const cert = new X509Certificate(this.options.certificatePem);
    const certDer = cert.raw.toString('base64');
    const signedPropsId = 'xmldsig-signedprops';
    const signatureId = `Signature-${createHash('sha256').update(unsignedXml).digest('hex').slice(0, 16)}`;
    const refId = 'xmldsig-ref0';

    const signedProps =
      `<etsi:SignedProperties Id="${signedPropsId}">` +
      `<etsi:SignedSignatureProperties>` +
      `<etsi:SigningTime>${new Date().toISOString()}</etsi:SigningTime>` +
      `<etsi:SigningCertificateV2><etsi:Cert><etsi:CertDigest>` +
      `<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>` +
      `<ds:DigestValue>${sha256Base64(cert.raw)}</ds:DigestValue>` +
      `</etsi:CertDigest></etsi:Cert></etsi:SigningCertificateV2>` +
      (this.options.policyId
        ? `<etsi:SignaturePolicyIdentifier><etsi:SignaturePolicyId><etsi:SigPolicyId><etsi:Identifier>${this.options.policyId}</etsi:Identifier></etsi:SigPolicyId>` +
          (this.options.policyHash
            ? `<etsi:SigPolicyHash><ds:DigestMethod Algorithm="${this.options.policyHashAlgorithm ?? 'http://www.w3.org/2001/04/xmlenc#sha256'}"/><ds:DigestValue>${this.options.policyHash}</ds:DigestValue></etsi:SigPolicyHash>`
            : '') +
          `</etsi:SignaturePolicyId></etsi:SignaturePolicyIdentifier>`
        : '') +
      `</etsi:SignedSignatureProperties></etsi:SignedProperties>`;

    const qualifyingProps =
      `<etsi:QualifyingProperties Target="#${signatureId}" xmlns:etsi="http://uri.etsi.org/01903/v1.3.2#">` +
      signedProps +
      `</etsi:QualifyingProperties>`;

    const signedInfoTemplate = (signedPropsDigest: string, docDigest: string) =>
      `<ds:SignedInfo xmlns:ds="http://www.w3.org/2000/09/xmldsig#">` +
      `<ds:CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>` +
      `<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>` +
      `<ds:Reference Id="${refId}" URI=""><ds:Transforms>` +
      `<ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>` +
      `<ds:Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>` +
      `</ds:Transforms><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>` +
      `<ds:DigestValue>${docDigest}</ds:DigestValue></ds:Reference>` +
      `<ds:Reference URI="#${signedPropsId}" Type="http://uri.etsi.org/01903#SignedProperties">` +
      `<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>` +
      `<ds:DigestValue>${signedPropsDigest}</ds:DigestValue></ds:Reference>` +
      `</ds:SignedInfo>`;

    const c14nDoc = canonicalizeSimple(unsignedXml);
    const docDigest = sha256Base64(c14nDoc);
    const signedPropsDigest = sha256Base64(canonicalizeSimple(signedProps));
    const signedInfo = signedInfoTemplate(signedPropsDigest, docDigest);

    const signer = createSign('RSA-SHA256');
    signer.update(canonicalizeSimple(signedInfo));
    signer.end();
    const signatureValue = signer
      .sign({
        key: this.options.privateKeyPem,
        passphrase: this.options.privateKeyPassphrase,
      })
      .toString('base64');

    const signature =
      `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="${signatureId}">` +
      signedInfo +
      `<ds:SignatureValue>${signatureValue}</ds:SignatureValue>` +
      `<ds:KeyInfo><ds:X509Data><ds:X509Certificate>${certDer}</ds:X509Certificate></ds:X509Data></ds:KeyInfo>` +
      `<ds:Object>${qualifyingProps}</ds:Object>` +
      `</ds:Signature>`;

    const ext = extractTag(unsignedXml, 'ext:UBLExtensions');
    let signedXml: string;
    if (ext) {
      signedXml = unsignedXml.replace(
        ext,
        ext.replace(
          '</ext:UBLExtensions>',
          `<ext:UBLExtension><ext:ExtensionContent>${signature}</ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>`,
        ),
      );
    } else if (unsignedXml.includes('</Invoice>')) {
      signedXml = unsignedXml.replace('</Invoice>', `${signature}\n</Invoice>`);
    } else {
      signedXml = unsignedXml + signature;
    }

    return { signedXml, signatureDigest: docDigest };
  }
}
