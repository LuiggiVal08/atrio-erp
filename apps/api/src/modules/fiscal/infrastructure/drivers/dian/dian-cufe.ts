import { createHash } from 'node:crypto';

export interface DianCufeInput {
  invoiceNumber: string;
  issueDate: string;
  issueTime: string;
  lineExtensionAmount: string;
  taxCode1: string;
  taxAmount1: string;
  taxCode2: string;
  taxAmount2: string;
  taxCode3: string;
  taxAmount3: string;
  payableAmount: string;
  supplierNit: string;
  customerNit: string;
  technicalKey: string;
  environment: '1' | '2';
}

export function calculateDianCufe(input: DianCufeInput): string {
  const raw = [
    input.invoiceNumber,
    input.issueDate,
    input.issueTime,
    input.lineExtensionAmount,
    input.taxCode1,
    input.taxAmount1,
    input.taxCode2,
    input.taxAmount2,
    input.taxCode3,
    input.taxAmount3,
    input.payableAmount,
    input.supplierNit,
    input.customerNit,
    input.technicalKey,
    input.environment,
  ].join('');
  return createHash('sha384').update(raw, 'utf8').digest('hex');
}
