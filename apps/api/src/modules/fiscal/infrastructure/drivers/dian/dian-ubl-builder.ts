import { createHash } from 'node:crypto';

import type { CanonicalFiscalPayload } from '@/modules/fiscal/domain/canonical-fiscal-document';

export type DianUblDocumentType = 'Invoice' | 'CreditNote' | 'DebitNote';

export interface DianUblBuildOptions {
  cufe?: string;
  cude?: string;
  profileExecutionId: '1' | '2';
  softwareId?: string;
  softwarePin?: string;
  technicalKey: string;
  qrBaseUrl: string;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
function money(value: number): string {
  return value.toFixed(2);
}
function formatQty(value: number): string {
  return value.toFixed(3);
}
function issueDate(iso: string): string {
  return iso.slice(0, 10);
}
function issueTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}-00:00`;
}

function docType(payload: CanonicalFiscalPayload): DianUblDocumentType {
  if (payload.documentType === 'credit_note') return 'CreditNote';
  if (payload.documentType === 'debit_note') return 'DebitNote';
  return 'Invoice';
}

function invoiceTypeCode(type: DianUblDocumentType): string {
  if (type === 'CreditNote') return '91';
  if (type === 'DebitNote') return '92';
  return '01';
}

function taxScheme(taxType: string): { id: string; name: string } {
  const normalized = taxType.toUpperCase();
  if (normalized.includes('INC') || normalized === '04') return { id: '04', name: 'INC' };
  if (normalized.includes('ICA') || normalized === '03') return { id: '03', name: 'ICA' };
  if (normalized.includes('RET') && normalized.includes('IVA'))
    return { id: '05', name: 'ReteIVA' };
  if (normalized.includes('RET') && normalized.includes('FUENTE'))
    return { id: '06', name: 'ReteFuente' };
  if (normalized.includes('RET') && normalized.includes('ICA'))
    return { id: '07', name: 'ReteICA' };
  if (normalized.includes('IVA') || normalized === '01') return { id: '01', name: 'IVA' };
  return { id: '01', name: normalized || 'IVA' };
}

function buildTaxSubtotals(payload: CanonicalFiscalPayload, currency: string): string {
  const groups = new Map<
    string,
    { base: number; amount: number; rate: number; isWithholding: boolean; id: string; name: string }
  >();
  for (const tax of payload.taxes) {
    const scheme = taxScheme(tax.taxType);
    const key = `${scheme.id}:${tax.rate}:${tax.isWithholding}`;
    const prev = groups.get(key) ?? {
      base: 0,
      amount: 0,
      rate: tax.rate,
      isWithholding: tax.isWithholding,
      ...scheme,
    };
    prev.base += tax.baseAmount;
    prev.amount += tax.amount;
    groups.set(key, prev);
  }
  if (groups.size === 0) {
    groups.set('01:0:false', {
      base: payload.totals.subtotal,
      amount: payload.totals.taxTotal,
      rate: 0,
      isWithholding: false,
      id: '01',
      name: 'IVA',
    });
  }
  return Array.from(groups.values())
    .map(
      (g) => `    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${currency}">${money(g.base)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${currency}">${money(g.amount)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:Percent>${money(g.rate)}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>${g.id}</cbc:ID><cbc:Name>${xmlEscape(g.name)}</cbc:Name></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>`,
    )
    .join('\n');
}

function lineTag(type: DianUblDocumentType): 'InvoiceLine' | 'CreditNoteLine' | 'DebitNoteLine' {
  if (type === 'CreditNote') return 'CreditNoteLine';
  if (type === 'DebitNote') return 'DebitNoteLine';
  return 'InvoiceLine';
}
function qtyTag(
  type: DianUblDocumentType,
): 'InvoicedQuantity' | 'CreditedQuantity' | 'DebitedQuantity' {
  if (type === 'CreditNote') return 'CreditedQuantity';
  if (type === 'DebitNote') return 'DebitedQuantity';
  return 'InvoicedQuantity';
}

function buildLines(
  payload: CanonicalFiscalPayload,
  currency: string,
  type: DianUblDocumentType,
): string {
  const lt = lineTag(type);
  const qt = qtyTag(type);
  return payload.lines
    .map((line, index) => {
      const lineBase = line.quantity * line.unitPrice - line.discountAmount;
      const scheme = taxScheme(line.taxLiability ?? (line.taxRate > 0 ? 'IVA' : '01'));
      return `    <cac:${lt}>
      <cbc:ID>${index + 1}</cbc:ID>
      <cbc:${qt} unitCode="EA">${formatQty(line.quantity)}</cbc:${qt}>
      <cbc:LineExtensionAmount currencyID="${currency}">${money(lineBase)}</cbc:LineExtensionAmount>
      <cac:TaxTotal>
        <cbc:TaxAmount currencyID="${currency}">${money(line.taxAmount)}</cbc:TaxAmount>
        <cac:TaxSubtotal>
          <cbc:TaxableAmount currencyID="${currency}">${money(lineBase)}</cbc:TaxableAmount>
          <cbc:TaxAmount currencyID="${currency}">${money(line.taxAmount)}</cbc:TaxAmount>
          <cac:TaxCategory>
            <cbc:Percent>${money(line.taxRate)}</cbc:Percent>
            <cac:TaxScheme><cbc:ID>${scheme.id}</cbc:ID><cbc:Name>${xmlEscape(scheme.name)}</cbc:Name></cac:TaxScheme>
          </cac:TaxCategory>
        </cac:TaxSubtotal>
      </cac:TaxTotal>
      <cac:Item><cbc:Description>${xmlEscape(line.description)}</cbc:Description></cac:Item>
      <cac:Price><cbc:PriceAmount currencyID="${currency}">${money(line.unitPrice)}</cbc:PriceAmount></cac:Price>
    </cac:${lt}>`;
    })
    .join('\n');
}

function buildBillingReference(payload: CanonicalFiscalPayload): string {
  if (!payload.previousDocument) return '';
  const ref = payload.previousDocument;
  return `  <cac:BillingReference>
    <cac:InvoiceDocumentReference>
      <cbc:ID>${xmlEscape(ref.documentNumber)}</cbc:ID>
      <cbc:UUID${ref.cufe ? ` schemeName="CUFE-SHA384"` : ''}>${xmlEscape(ref.cufe ?? ref.fiscalNumber ?? ref.documentId)}</cbc:UUID>
      <cbc:IssueDate>${ref.issuedAt ? issueDate(ref.issuedAt) : ''}</cbc:IssueDate>
    </cac:InvoiceDocumentReference>
  </cac:BillingReference>`;
}

function buildPaymentMeans(payload: CanonicalFiscalPayload): string {
  const pm = payload.paymentMeans;
  const code = pm?.code ?? '1';
  const due = pm?.dueDate
    ? `\n    <cbc:PaymentDueDate>${xmlEscape(pm.dueDate)}</cbc:PaymentDueDate>`
    : '';
  const id = pm?.paymentId ? `\n    <cbc:PaymentID>${xmlEscape(pm.paymentId)}</cbc:PaymentID>` : '';
  return `  <cac:PaymentMeans>
    <cbc:ID>1</cbc:ID>
    <cbc:PaymentMeansCode>${xmlEscape(code)}</cbc:PaymentMeansCode>${due}${id}
  </cac:PaymentMeans>`;
}

function buildExchangeRate(payload: CanonicalFiscalPayload): string {
  if (!payload.exchangeRate || payload.currency === 'COP') return '';
  return `  <cac:PaymentExchangeRate>
    <cbc:SourceCurrencyCode>${xmlEscape(payload.currency)}</cbc:SourceCurrencyCode>
    <cbc:TargetCurrencyCode>COP</cbc:TargetCurrencyCode>
    <cbc:CalculationRate>${money(payload.exchangeRate)}</cbc:CalculationRate>
    <cbc:Date>${issueDate(payload.issuedAt)}</cbc:Date>
  </cac:PaymentExchangeRate>`;
}

export function buildDianInvoiceXml(
  payload: CanonicalFiscalPayload,
  options: DianUblBuildOptions,
): string {
  const type = docType(payload);
  const currency = payload.currency || 'COP';
  const supplierNit = payload.issuer.taxId.replace(/\D/g, '');
  const customerNit = payload.recipient.taxId.replace(/\D/g, '');
  const date = issueDate(payload.issuedAt);
  const time = issueTime(payload.issuedAt);
  const uuid = options.cude ?? options.cufe ?? '';
  const uuidScheme = options.cude ? 'CUDE-SHA384' : 'CUFE-SHA384';
  const qr = `${options.qrBaseUrl}${uuid}`;
  const taxSubtotals = buildTaxSubtotals(payload, currency);
  const linesXml = buildLines(payload, currency, type);
  const billingRef = type !== 'Invoice' ? buildBillingReference(payload) : '';
  if (type !== 'Invoice' && !payload.previousDocument) {
    throw new Error(`DIAN ${type} requires previousDocument/BillingReference`);
  }

  const softwareSecurity =
    options.softwareId && options.softwarePin
      ? `  <cac:SoftwareSecurityCode>${createHash('sha384').update(`${options.softwareId}${options.softwarePin}${payload.documentNumber}`).digest('hex')}</cac:SoftwareSecurityCode>`
      : '';

  const rootAttrs =
    type === 'Invoice'
      ? `xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"`
      : type === 'CreditNote'
        ? `xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"`
        : `xmlns="urn:oasis:names:specification:ubl:schema:xsd:DebitNote-2"`;

  const profileId =
    type === 'Invoice'
      ? 'DIAN 2.1: Factura Electrónica de Venta'
      : type === 'CreditNote'
        ? 'DIAN 2.1: Nota Crédito de Factura Electrónica de Venta'
        : 'DIAN 2.1: Nota Débito de Factura Electrónica de Venta';

  return `<?xml version="1.0" encoding="UTF-8"?>
<${type} ${rootAttrs}
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:sts="dian:gov:co:facturaelectronica:Structures-2-1"
  xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <cbc:UBLVersionID>UBL 2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>10</cbc:CustomizationID>
  <cbc:ProfileID>${profileId}</cbc:ProfileID>
  <cbc:ProfileExecutionID>${options.profileExecutionId}</cbc:ProfileExecutionID>
  <cbc:ID>${xmlEscape(payload.documentNumber)}</cbc:ID>
  <cbc:UUID schemeName="${uuidScheme}">${uuid}</cbc:UUID>
  <cbc:IssueDate>${date}</cbc:IssueDate>
  <cbc:IssueTime>${time}</cbc:IssueTime>
  <cbc:${type === 'Invoice' ? 'InvoiceTypeCode' : type === 'CreditNote' ? 'CreditNoteTypeCode' : 'DebitNoteTypeCode'}>${invoiceTypeCode(type)}</cbc:${type === 'Invoice' ? 'InvoiceTypeCode' : type === 'CreditNote' ? 'CreditNoteTypeCode' : 'DebitNoteTypeCode'}>
  <cbc:DocumentCurrencyCode>${currency}</cbc:DocumentCurrencyCode>
${billingRef ? billingRef + '\n' : ''}  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${xmlEscape(supplierNit)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity><cbc:RegistrationName>${xmlEscape(payload.issuer.legalName)}</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${xmlEscape(customerNit)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity><cbc:RegistrationName>${xmlEscape(payload.recipient.legalName)}</cbc:RegistrationName></cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
${buildPaymentMeans(payload)}
${buildExchangeRate(payload) ? buildExchangeRate(payload) + '\n' : ''}  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${currency}">${money(payload.totals.taxTotal)}</cbc:TaxAmount>
${taxSubtotals}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${currency}">${money(payload.totals.subtotal)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${currency}">${money(payload.totals.subtotal)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${currency}">${money(payload.totals.grandTotal)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${currency}">${money(payload.totals.grandTotal)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${linesXml}
  <cac:DocumentReference><cbc:ID>QR</cbc:ID><cac:Attachment><cac:ExternalReference><cbc:URI>${xmlEscape(qr)}</cbc:URI></cac:ExternalReference></cac:Attachment></cac:DocumentReference>
${softwareSecurity ? softwareSecurity + '\n' : ''}</${type}>`;
}
