import { loadDianConfigFromEnv } from '@/modules/fiscal/infrastructure/drivers/dian/dian.config';

describe('loadDianConfigFromEnv', () => {
  it('defaults to DIAN habilitacion sandbox', () => {
    const cfg = loadDianConfigFromEnv({} as NodeJS.ProcessEnv);
    expect(cfg.profileExecutionId).toBe('2');
    expect(cfg.endpointUrl).toContain('vpfe-hab.dian.gov.co');
    expect(cfg.qrBaseUrl).toContain('catalogo-vpfe-hab.dian.gov.co');
  });

  it('uses production endpoint when profile execution is 1', () => {
    const cfg = loadDianConfigFromEnv({ DIAN_PROFILE_EXECUTION_ID: '1' } as NodeJS.ProcessEnv);
    expect(cfg.profileExecutionId).toBe('1');
    expect(cfg.endpointUrl).toContain('vpfe.dian.gov.co');
    expect(cfg.endpointUrl).not.toContain('vpfe-hab');
  });
});
