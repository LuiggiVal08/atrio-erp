export const PAYMENT_DESTINATION_TYPES = ['CASH_DRAWER', 'BANK_ACCOUNT', 'WALLET'] as const;
export type PaymentDestinationType = (typeof PAYMENT_DESTINATION_TYPES)[number];

export const PAYMENT_METHOD_TYPES = ['CASH', 'TRANSFER', 'CARD_POS', 'DIGITAL', 'OTHER'] as const;
export type PaymentMethodType = (typeof PAYMENT_METHOD_TYPES)[number];

export const PAYMENT_METHOD_TYPE_ALIASES: Record<string, PaymentMethodType> = {
  cash: 'CASH',
  CASH: 'CASH',
  transfer: 'TRANSFER',
  TRANSFER: 'TRANSFER',
  bank_transfer: 'TRANSFER',
  card: 'CARD_POS',
  CARD: 'CARD_POS',
  card_pos: 'CARD_POS',
  CARD_POS: 'CARD_POS',
  point: 'CARD_POS',
  pos: 'CARD_POS',
  digital: 'DIGITAL',
  DIGITAL: 'DIGITAL',
  wallet: 'DIGITAL',
  WALLET: 'DIGITAL',
  mobile_payment: 'DIGITAL',
  MOBILE_PAYMENT: 'DIGITAL',
  other: 'OTHER',
  OTHER: 'OTHER',
};

export const DESTINATIONS_FOR_METHOD_TYPE: Record<PaymentMethodType, PaymentDestinationType[]> = {
  CASH: ['CASH_DRAWER'],
  TRANSFER: ['BANK_ACCOUNT'],
  CARD_POS: ['BANK_ACCOUNT'],
  DIGITAL: ['BANK_ACCOUNT', 'WALLET'],
  OTHER: [...PAYMENT_DESTINATION_TYPES],
};

export const DEFAULT_DESTINATION_FOR_METHOD_TYPE: Record<
  PaymentMethodType,
  PaymentDestinationType
> = {
  CASH: 'CASH_DRAWER',
  TRANSFER: 'BANK_ACCOUNT',
  CARD_POS: 'BANK_ACCOUNT',
  DIGITAL: 'WALLET',
  OTHER: 'CASH_DRAWER',
};

export function normalizePaymentMethodType(value?: string | null): PaymentMethodType | null {
  if (!value) return null;
  return (
    PAYMENT_METHOD_TYPE_ALIASES[value] ??
    PAYMENT_METHOD_TYPE_ALIASES[value.toLowerCase().trim()] ??
    null
  );
}

export function normalizePaymentDestinationType(
  value?: string | null,
): PaymentDestinationType | null {
  if (!value) return null;
  const normalized = value.toUpperCase().trim();
  return PAYMENT_DESTINATION_TYPES.find((type) => type === normalized) ?? null;
}

export class PaymentMethod {
  constructor(
    public readonly id: string,
    public readonly tenantId: string,
    public readonly name: string,
    public readonly type: PaymentMethodType,
    public readonly currency: string,
    public readonly commissionRate: number | null,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
    public readonly destinationType: PaymentDestinationType = 'CASH_DRAWER',
    public readonly defaultAccountId: string | null = null,
    public readonly defaultWalletId: string | null = null,
    public readonly isSystem: boolean = false,
    public readonly applyTransactionTax: boolean = false,
    public readonly transactionTaxId: string | null = null,
  ) {}
}
