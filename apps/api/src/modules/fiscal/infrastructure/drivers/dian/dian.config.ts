import type { DianConfig, DianEnvironment } from './dian.types';

export function loadDianConfigFromEnv(env = process.env): DianConfig {
  const profileExecutionId = (env.DIAN_PROFILE_EXECUTION_ID === '1' ? '1' : '2') as DianEnvironment;
  return {
    technicalKey: env.DIAN_TECHNICAL_KEY ?? '',
    profileExecutionId,
    softwareId: env.DIAN_SOFTWARE_ID,
    softwarePin: env.DIAN_SOFTWARE_PIN,
    testSetId: env.DIAN_TEST_SET_ID,
    certificatePem: env.DIAN_CERT_PEM?.replace(/\\n/g, '\n'),
    privateKeyPem: env.DIAN_PRIVATE_KEY_PEM?.replace(/\\n/g, '\n'),
    privateKeyPassphrase: env.DIAN_PRIVATE_KEY_PASSPHRASE,
    qrBaseUrl:
      env.DIAN_QR_BASE_URL ??
      (profileExecutionId === '1'
        ? 'https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey='
        : 'https://catalogo-vpfe-hab.dian.gov.co/document/searchqr?documentkey='),
    endpointUrl:
      env.DIAN_ENDPOINT_URL ??
      (profileExecutionId === '1'
        ? 'https://vpfe.dian.gov.co/WcfDianCustomerServices.svc'
        : 'https://vpfe-hab.dian.gov.co/WcfDianCustomerServices.svc'),
  };
}
