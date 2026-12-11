import {
  buildZReportNumber,
  isCashReportType,
  normalizeRegisterCode,
} from '../../../src/modules/cash-payments/domain/cash-report.entity';

describe('cash report entity helpers', () => {
  it('formatea el número Z con código de caja y secuencia', () => {
    const number = buildZReportNumber({
      registerCode: 'CJ 01',
      date: new Date('2026-12-05T10:00:00Z'),
      sequence: 42,
    });

    expect(number).toBe('Z-CJ-01-20261205-000042');
  });

  it('usa CAJA cuando el código está vacío', () => {
    expect(
      buildZReportNumber({
        registerCode: '   ',
        date: new Date('2026-01-02T00:00:00Z'),
        sequence: 1,
      }),
    ).toBe('Z-CAJA-20260102-000001');
  });

  it('normaliza códigos con acentos y símbolos', () => {
    expect(normalizeRegisterCode(' caja #1 ')).toBe('CAJA-1');
    expect(normalizeRegisterCode(null)).toBe('CAJA');
  });

  it('reconoce solo los tipos X y Z', () => {
    expect(isCashReportType('X')).toBe(true);
    expect(isCashReportType('Z')).toBe(true);
    expect(isCashReportType('Y')).toBe(false);
  });
});
