import type { PrismaService } from '@/infrastructure/database/prisma.service';

type MovementReferenceInput = {
  id: string;
  referenceType: string | null;
  referenceId: string | null;
  paymentMethod: string | null;
  currency: string;
  amount: unknown;
  description: string | null;
};

export type MovementReferenceInfo = {
  documentNumber: string | null;
  paymentReference: string | null;
  reference: string;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const normalizeDocumentType = (referenceType: string | null) =>
  referenceType?.replace(/-/g, '_') ?? '';

const paymentKey = (input: {
  documentType: string | null;
  documentId: string | null;
  method: string | null;
  currency: string;
  amount: unknown;
}) =>
  [
    normalizeDocumentType(input.documentType),
    input.documentId ?? '',
    input.method ?? '',
    input.currency,
    round2(Number(input.amount)),
  ].join('|');

export async function resolveMovementReferences(
  prisma: PrismaService,
  input: {
    tenantId: string;
    destinationType: 'BANK_ACCOUNT' | 'WALLET';
    destinationId: string;
    movements: MovementReferenceInput[];
  },
): Promise<Map<string, MovementReferenceInfo>> {
  const referenceIds = [
    ...new Set(
      input.movements
        .map((movement) => movement.referenceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const orderIds = [
    ...new Set(
      input.movements
        .filter((movement) => normalizeDocumentType(movement.referenceType) === 'sales_order')
        .map((movement) => movement.referenceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const invoiceIds = [
    ...new Set(
      input.movements
        .filter((movement) => normalizeDocumentType(movement.referenceType) === 'sales_invoice')
        .map((movement) => movement.referenceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const purchaseIds = [
    ...new Set(
      input.movements
        .filter((movement) => normalizeDocumentType(movement.referenceType) === 'purchase_invoice')
        .map((movement) => movement.referenceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [orders, invoices, purchases, paymentLines] = await Promise.all([
    orderIds.length
      ? prisma.salesOrder.findMany({
          where: { id: { in: orderIds }, tenantId: input.tenantId },
          select: { id: true, document: { select: { documentNumber: true } } },
        })
      : [],
    invoiceIds.length
      ? prisma.salesInvoice.findMany({
          where: { id: { in: invoiceIds }, tenantId: input.tenantId },
          select: { id: true, document: { select: { documentNumber: true } } },
        })
      : [],
    purchaseIds.length
      ? prisma.purchaseInvoice.findMany({
          where: { id: { in: purchaseIds }, tenantId: input.tenantId },
          select: { id: true, invoiceNumber: true },
        })
      : [],
    referenceIds.length
      ? prisma.paymentLine.findMany({
          where: {
            tenantId: input.tenantId,
            destinationType: input.destinationType,
            destinationId: input.destinationId,
            documentId: { in: referenceIds },
            paymentReference: { not: null },
          },
          select: {
            documentType: true,
            documentId: true,
            method: true,
            currency: true,
            amount: true,
            paymentReference: true,
          },
        })
      : [],
  ]);

  const documentNumberById = new Map<string, string>();
  for (const order of orders) {
    if (order.document?.documentNumber) {
      documentNumberById.set(order.id, order.document.documentNumber);
    }
  }
  for (const invoice of invoices) {
    if (invoice.document?.documentNumber) {
      documentNumberById.set(invoice.id, invoice.document.documentNumber);
    }
  }
  for (const purchase of purchases) {
    if (purchase.invoiceNumber) {
      documentNumberById.set(purchase.id, purchase.invoiceNumber);
    }
  }

  const paymentReferencesByKey = new Map<string, Set<string>>();
  for (const line of paymentLines) {
    const reference = line.paymentReference?.trim();
    if (!reference) continue;
    const key = paymentKey({
      documentType: line.documentType,
      documentId: line.documentId,
      method: line.method,
      currency: line.currency,
      amount: line.amount,
    });
    const references = paymentReferencesByKey.get(key) ?? new Set<string>();
    references.add(reference);
    paymentReferencesByKey.set(key, references);
  }

  const result = new Map<string, MovementReferenceInfo>();
  for (const movement of input.movements) {
    const documentNumber = movement.referenceId
      ? documentNumberById.get(movement.referenceId) ?? null
      : null;
    const references = movement.referenceId
      ? paymentReferencesByKey.get(
          paymentKey({
            documentType: movement.referenceType,
            documentId: movement.referenceId,
            method: movement.paymentMethod,
            currency: movement.currency,
            amount: movement.amount,
          }),
        )
      : undefined;
    const paymentReference = references?.size
      ? [...references].join(' / ')
      : null;

    result.set(movement.id, {
      documentNumber,
      paymentReference,
      reference:
        paymentReference ??
        documentNumber ??
        movement.description ??
        movement.referenceType ??
        movement.paymentMethod ??
        '',
    });
  }

  return result;
}
