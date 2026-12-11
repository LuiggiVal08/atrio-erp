import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PaymentForm } from '@/modules/pos/panels/PaymentForm';

const setPaymentContext = vi.fn();
const fixtures = vi.hoisted(() => ({
  rates: [] as Array<{
    id: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number;
    date: string;
    source: string;
    provider: string | null;
  }>,
  pricingCurrency: { baseCurrency: 'USD', currency: 'USD' } as {
    baseCurrency: string;
    currency: string;
  },
  pricingCurrencyCalls: [] as Array<string | null>,
  baseTotal: 100,
  bankAccounts: [{ id: 'acc-1', bankName: 'Banesco', accountNumber: '1234', currency: 'VES' }],
  wallets: [] as unknown[],
  cashRegisters: [] as Array<{ id: string; branchId?: string }>,
  availableDenominations: [] as Array<{
    id: string;
    currency: string;
    denomValue: number;
    isActive: boolean;
    available: number | null;
  }>,
  tenantCurrencies: [
    { currency: 'VES', isBase: true, isEnabled: true, displayOrder: 0 },
    { currency: 'USD', isBase: false, isEnabled: true, displayOrder: 1 },
    { currency: 'EUR', isBase: false, isEnabled: false, displayOrder: 2 },
  ],
  effectiveCurrencies: [
    { currency: 'VES', isBase: true, isEnabled: true, displayOrder: 0 },
    { currency: 'USD', isBase: false, isEnabled: false, displayOrder: 1 },
  ],
  paymentMethods: [
    {
      id: 'pm-cash',
      name: 'Efectivo',
      type: 'CASH',
      destinationType: 'CASH_DRAWER',
      commissionRate: null,
      isActive: true,
      applyTransactionTax: true,
      transactionTaxId: 'tax-igtf',
    },
    {
      id: 'pm-point',
      name: 'Punto',
      type: 'CARD_POS',
      destinationType: 'BANK_ACCOUNT',
      commissionRate: 0.03,
      defaultAccountId: 'acc-1',
      isActive: true,
    },
    {
      id: 'pm-paypal',
      name: 'PayPal',
      type: 'DIGITAL',
      destinationType: 'WALLET',
      commissionRate: 0.03,
      defaultWalletId: 'wal-1',
      defaultDestinationCurrency: 'USD',
      isActive: true,
      applyTransactionTax: true,
      transactionTaxId: 'tax-igtf',
    },
    {
      id: 'pm-binance',
      name: 'Binance',
      type: 'DIGITAL',
      destinationType: 'WALLET',
      commissionRate: null,
      defaultWalletId: 'wal-1',
      defaultDestinationCurrency: 'USD',
      isActive: true,
      applyTransactionTax: true,
      transactionTaxId: 'tax-igtf',
    },
    {
      id: 'pm-mobile',
      name: 'Pago Móvil Mercantil',
      type: 'MOBILE_PAYMENT',
      destinationType: 'BANK_ACCOUNT',
      commissionRate: 0,
      defaultAccountId: 'acc-1',
      isActive: true,
    },
  ],
}));

vi.mock('@/modules/settings/hooks/useTenant', () => ({
  useTenant: () => ({ data: { country: 'VE', isSpecialTaxpayer: true } }),
}));

vi.mock('@/modules/localization/hooks/useTaxes', () => ({
  useTaxes: () => ({
    data: [
      {
        id: 'tax-igtf',
        name: 'IGTF',
        code: 'VE_IGTF_3',
        localCode: 'IGTF',
        rate: 3,
        type: 'TRANSACTION_TAX',
        country: 'VE',
        isActive: true,
      },
    ],
  }),
}));

vi.mock('@/core/auth/store', () => ({
  useAuthStore: (selector: (state: { user: { tenantId: string | null } | null }) => unknown) =>
    selector({ user: { tenantId: 'tenant-1' } }),
}));

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ locale: 'es', t: (key: string) => key }),
}));

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  usePricingCurrency: (branchId?: string | null) => {
    fixtures.pricingCurrencyCalls.push(branchId ?? null);
    return { data: fixtures.pricingCurrency };
  },
  useTenantCurrencies: () => ({ data: fixtures.tenantCurrencies }),
  useEffectiveCurrencies: (branchId?: string | null) => ({
    data: branchId ? fixtures.effectiveCurrencies : undefined,
  }),
}));

vi.mock('@/modules/localization/hooks/useCurrencyRates', () => ({
  useCurrencyRates: () => ({ data: fixtures.rates }),
}));

vi.mock('@/modules/cash/hooks/useBankAccounts', () => ({
  useBankAccounts: () => ({ data: fixtures.bankAccounts }),
}));

vi.mock('@/modules/cash/hooks/useWallets', () => ({
  useWallets: () => ({ data: fixtures.wallets }),
}));

vi.mock('@/modules/cash/hooks/useCashSession', () => ({
  useAvailableCashDenominations: () => ({ data: fixtures.availableDenominations }),
}));

vi.mock('@/modules/cash/hooks/usePaymentMethods', () => ({
  usePaymentMethods: () => ({ data: fixtures.paymentMethods }),
}));

vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({ data: fixtures.cashRegisters }),
}));

vi.mock('@/modules/pos/store/pos-store', () => ({
  usePosTotals: () => ({ baseTotal: fixtures.baseTotal }),
  usePosStore: (
    selector: (state: {
      setPaymentContext: typeof setPaymentContext;
      session: { id: string; cashRegisterId: string | null };
    }) => unknown,
  ) =>
    selector({
      setPaymentContext,
      session: { id: 'session-1', cashRegisterId: fixtures.cashRegisters[0]?.id ?? null },
    }),
}));

afterEach(() => {
  cleanup();
  setPaymentContext.mockClear();
  delete fixtures.paymentMethods[0].defaultDestinationCurrency;
  fixtures.pricingCurrency = { baseCurrency: 'USD', currency: 'USD' };
  fixtures.pricingCurrencyCalls = [];
  fixtures.baseTotal = 100;
  fixtures.rates = [];
  fixtures.wallets = [];
  fixtures.cashRegisters = [];
  fixtures.availableDenominations = [];
});

function paymentEditor(paymentNumber: number) {
  return screen.getByRole('dialog', { name: `Editar pago ${paymentNumber}` });
}

async function openNewPayment(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Agregar pago' }));
  return paymentEditor(1);
}

async function openPaymentEditor(user: ReturnType<typeof userEvent.setup>, paymentNumber = 1) {
  await user.click(screen.getByRole('button', { name: `Editar pago ${paymentNumber}` }));
  return paymentEditor(paymentNumber);
}

async function ensurePaymentEditor(user: ReturnType<typeof userEvent.setup>, paymentNumber = 1) {
  const open = screen.queryByRole('dialog', { name: `Editar pago ${paymentNumber}` });
  if (open) return open;
  return screen.queryByRole('button', { name: `Editar pago ${paymentNumber}` })
    ? openPaymentEditor(user, paymentNumber)
    : openNewPayment(user);
}

async function choosePaymentMethod(
  user: ReturnType<typeof userEvent.setup>,
  methodName: string,
  paymentNumber = 1,
) {
  const drawer = await ensurePaymentEditor(user, paymentNumber);
  await user.click(within(drawer).getByRole('button', { name: methodName }));
}

async function savePaymentEditor(user: ReturnType<typeof userEvent.setup>, paymentNumber = 1) {
  await user.click(
    within(paymentEditor(paymentNumber)).getByRole('button', { name: 'Guardar pago' }),
  );
}

async function setReceivedAmount(
  user: ReturnType<typeof userEvent.setup>,
  value: string,
  paymentNumber = 1,
) {
  const drawer = await ensurePaymentEditor(user, paymentNumber);
  const input = within(drawer).getByRole('spinbutton', { name: 'Monto recibido' });
  await user.clear(input);
  await user.type(input, value);
  await savePaymentEditor(user, paymentNumber);
}

describe('PaymentForm catalog autofill', () => {
  it('muestra la lista de pagos con Editar/Eliminar y edita el registro completo en un drawer', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    expect(screen.queryByRole('spinbutton', { name: 'Monto recibido' })).not.toBeInTheDocument();
    expect(screen.getByText('No hay pagos registrados')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar pago 1' })).not.toBeInTheDocument();

    await choosePaymentMethod(user, 'Punto');
    expect(
      within(paymentEditor(1)).getByRole('spinbutton', { name: 'Monto recibido' }),
    ).toHaveValue(103);

    await savePaymentEditor(user);
    expect(screen.getByText(/Punto · Base del pago/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Editar pago 1' })).not.toBeInTheDocument();
  });

  it('no registra el pago al cancelar el formulario de alta', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);
    const amount = within(drawer).getByRole('spinbutton', { name: 'Monto recibido' });
    await user.clear(amount);
    await user.type(amount, '250');
    await user.click(within(drawer).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog', { name: 'Editar pago 1' })).not.toBeInTheDocument();
    expect(screen.getByText('No hay pagos registrados')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar pago 1' })).not.toBeInTheDocument();
  });

  it('elimina un pago desde la lista', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '100');
    await user.click(screen.getByRole('button', { name: 'Agregar pago' }));
    await savePaymentEditor(user, 2);
    expect(screen.getByRole('button', { name: 'Editar pago 2' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Eliminar pago 2' }));

    expect(screen.queryByRole('button', { name: 'Editar pago 2' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar pago 1' })).toBeInTheDocument();
  });

  it('fills currency, default destination and surcharged amount when a method is selected', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);

    expect(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(100);
    expect(within(drawer).getByRole('combobox', { name: 'Moneda' })).toHaveValue('VES');

    await choosePaymentMethod(user, 'Punto');

    expect(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(103);
    expect(within(drawer).getByRole('combobox', { name: 'Moneda' })).toHaveValue('VES');
    expect(within(drawer).getByRole('combobox', { name: 'Cuenta destino' })).toHaveValue('acc-1');

    await savePaymentEditor(user);
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          amount: 100,
          currency: 'VES',
          paymentMethodId: 'pm-point',
          destinationId: 'acc-1',
          bankName: 'Banesco',
        }),
      ]),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  it('keeps the current currency when a cash method is selected', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    fixtures.paymentMethods[0].defaultDestinationCurrency = 'USD';
    await choosePaymentMethod(user, 'Efectivo');

    expect(screen.getByRole('combobox', { name: 'Moneda' })).toHaveValue('VES');
    expect(screen.getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(100);
  });

  it('locks the currency selector when a wallet destination is resolved', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.wallets = [{ id: 'wal-1', name: 'PayPal USD', currency: 'USD', isActive: true }];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'PayPal');

    const currency = screen.getByRole('combobox', { name: 'Moneda' });
    expect(currency).toHaveValue('USD');
    expect(currency).toBeDisabled();
  });

  it('limits cash currencies to the enabled tenant currencies', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'Efectivo');

    const currency = screen.getByRole('combobox', { name: 'Moneda' }) as HTMLSelectElement;
    expect(Array.from(currency.options).map((option) => option.value)).toEqual(['VES', 'USD']);
    expect(currency).not.toBeDisabled();
  });

  it('limits cash currencies to the ones enabled for the active branch', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.cashRegisters = [{ id: 'reg-1', branchId: 'branch-1' }];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'Efectivo');

    const currency = screen.getByRole('combobox', { name: 'Moneda' }) as HTMLSelectElement;
    expect(Array.from(currency.options).map((option) => option.value)).toEqual(['VES']);
  });

  it('does not compound the surcharge when the same method is selected twice', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'Punto');
    await choosePaymentMethod(user, 'Punto');

    expect(screen.getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(103);
  });

  it('switches to the default destination currency before the destination catalog loads', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);
    expect(within(drawer).getByRole('combobox', { name: 'Moneda' })).toHaveValue('VES');

    await choosePaymentMethod(user, 'PayPal');

    expect(within(drawer).getByRole('combobox', { name: 'Moneda' })).toHaveValue('USD');
    expect(within(drawer).getByRole('combobox', { name: 'Billetera destino' })).toHaveValue(
      'wal-1',
    );
  });

  it('converts the amount to the method currency and applies its commission', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.rates = [
      {
        id: 'rate-usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 54.5,
        date: '2026-11-27',
        source: 'manual',
        provider: null,
      },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);
    expect(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(100);

    await choosePaymentMethod(user, 'PayPal');

    expect(screen.getByRole('combobox', { name: 'Moneda' })).toHaveValue('USD');
    expect(screen.getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(1.96);

    await choosePaymentMethod(user, 'PayPal');

    expect(screen.getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(1.96);
  });

  it('formats the surcharge in the payment currency and includes IGTF in the payable total', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.rates = [
      {
        id: 'rate-usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 54.5,
        date: '2026-11-27',
        source: 'manual',
        provider: null,
      },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'PayPal');

    const methodLine = screen.getByText(
      (_, element) =>
        element?.tagName === 'P' && (element.textContent ?? '').includes('Recargo 3 %'),
    );
    expect(methodLine).toHaveTextContent('US$ 0.06 · IGTF 3 %: US$ 0.06 · Base del pago US$ 1.84');
    expect(screen.getByText('Total de la venta').parentElement).toHaveTextContent('106,54');
    expect(screen.getByText('IGTF incluido')).toBeInTheDocument();
    expect(screen.getByText('Deuda de la venta (productos + IVA)')).toBeInTheDocument();
    expect(screen.getByText('Abono del pago (recibido − recargo − IGTF)')).toBeInTheDocument();
  });

  it('rounds the suggested foreign amount up so the sale is covered', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.baseTotal = 23_855.60;
    fixtures.rates = [
      {
        id: 'rate-usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 926.3592,
        date: '2026-11-27',
        source: 'sync',
        provider: null,
      },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await choosePaymentMethod(user, 'PayPal');

    expect(screen.getByRole('spinbutton', { name: 'Monto recibido' })).toHaveValue(27.3);
    expect(screen.queryByText('Falta')).not.toBeInTheDocument();
  });

  it('no genera vuelto de un centavo al completar un pago mixto USD/VES', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'USD' };
    fixtures.baseTotal = 14_721.7;
    fixtures.rates = [
      {
        id: 'rate-usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 926.3592,
        date: '2026-11-27',
        source: 'sync',
        provider: null,
      },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);
    await user.click(within(drawer).getByRole('button', { name: 'Efectivo' }));
    await user.selectOptions(within(drawer).getByRole('combobox', { name: 'Moneda' }), 'USD');
    await user.clear(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' }));
    await user.type(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' }), '15');
    await savePaymentEditor(user);
    await user.click(screen.getByRole('button', { name: 'Agregar pago' }));
    await choosePaymentMethod(user, 'Pago Móvil Mercantil', 2);

    expect(
      within(paymentEditor(2)).getByRole('spinbutton', { name: 'Monto recibido' }),
    ).toHaveValue(1233.91);
    const paidLine = screen.getByText(
      (_, element) =>
        element?.tagName === 'SPAN' && (element.textContent ?? '').startsWith('Recibido:'),
    );
    expect(paidLine).toHaveTextContent('15.129,30');
    expect(screen.queryByText('Cambio')).not.toBeInTheDocument();
  });

  it('no acumula deuda al cambiar el método de un pago mixto', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'USD', currency: 'USD' };
    fixtures.baseTotal = 39759.34;
    fixtures.wallets = [{ id: 'wal-1', name: 'USD Wallet', currency: 'USD', isActive: true }];
    fixtures.rates = [
      {
        id: 'rate-usd-ves',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 926.3592,
        date: '2026-11-27',
        source: 'sync',
        provider: null,
      },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    const drawer = await openNewPayment(user);
    await user.click(within(drawer).getByRole('button', { name: 'Efectivo' }));
    await user.clear(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' }));
    await user.type(within(drawer).getByRole('spinbutton', { name: 'Monto recibido' }), '40');
    await savePaymentEditor(user);
    await user.click(screen.getByRole('button', { name: 'Agregar pago' }));
    await choosePaymentMethod(user, 'Pago Móvil Mercantil', 2);
    const editorAmount = () =>
      within(paymentEditor(2)).getByRole('spinbutton', { name: 'Monto recibido' });

    expect(editorAmount()).toHaveValue(3788.81);

    await choosePaymentMethod(user, 'Binance', 2);
    expect(editorAmount()).toHaveValue(4.21);

    await choosePaymentMethod(user, 'Pago Móvil Mercantil', 2);
    expect(editorAmount()).toHaveValue(3788.81);

    await choosePaymentMethod(user, 'PayPal', 2);
    expect(editorAmount()).toHaveValue(4.33);

    await choosePaymentMethod(user, 'Binance', 2);
    expect(editorAmount()).toHaveValue(4.21);

    await choosePaymentMethod(user, 'Pago Móvil Mercantil', 2);
    expect(editorAmount()).toHaveValue(3788.81);

    const paidLine = screen.getByText(
      (_, element) =>
        element?.tagName === 'SPAN' && (element.textContent ?? '').startsWith('Recibido:'),
    );
    expect(paidLine).toHaveTextContent(/40[.,]833[.,]92/);
    expect(screen.queryByText('Cambio')).not.toBeInTheDocument();
  });

  it('sends the typed gross cash amount as receivedAmount', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '100');
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ amount: 100, receivedAmount: 100 })]),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([]),
    );
  });

  it('abre el drawer al intentar cobrar con vuelto en efectivo sin desglose', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '120');
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(screen.getByRole('dialog', { name: 'Dar vuelto' })).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends mixed change lines with customer acceptance', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.rates = [
      {
        id: 'rate-1',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 40,
        date: '2026-01-01',
        source: 'manual',
        provider: null,
      },
    ];
    fixtures.availableDenominations = [
      { id: 'den-ves-10', currency: 'VES', denomValue: 10, isActive: true, available: 1 },
      { id: 'den-usd-1', currency: 'USD', denomValue: 1, isActive: true, available: 1 },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '150');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    await user.click(within(drawer).getByRole('button', { name: 'Sugerir billetes' }));
    fireEvent.change(within(drawer).getByRole('checkbox', { name: 'Aceptada por el cliente' }), {
      target: { checked: true },
    });
    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([
        expect.objectContaining({ currency: 'VES', amount: 10 }),
        expect.objectContaining({ currency: 'USD', amount: 1, acceptedByCustomer: true }),
      ]),
    );
  });

  it('convierte los billetes extranjeros al vuelto documental', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.rates = [
      {
        id: 'rate-1',
        fromCurrency: 'USD',
        toCurrency: 'VES',
        rate: 40,
        date: '2026-01-01',
        source: 'manual',
        provider: null,
      },
    ];
    fixtures.availableDenominations = [
      { id: 'den-usd-1', currency: 'USD', denomValue: 1, isActive: true, available: 5 },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '140');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    await user.click(within(drawer).getByRole('button', { name: 'Sugerir billetes' }));

    expect(within(drawer).getByText(/Entregado:/).parentElement).toHaveTextContent(/1[.,]00/);
    expect(within(drawer).getByText(/Equivale:/).parentElement).toHaveTextContent(/40[.,]00/);
    fireEvent.change(within(drawer).getByRole('checkbox', { name: 'Aceptada por el cliente' }), {
      target: { checked: true },
    });

    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([expect.objectContaining({ currency: 'USD', amount: 1 })]),
    );
  });

  it('opens a lateral drawer to give change without confirming with Enter inside it', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-10', currency: 'VES', denomValue: 10, isActive: true, available: 2 },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '120');
    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dar vuelto' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    expect(within(drawer).getByText(/Cambio a entregar/)).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Sugerir billetes' }));
    await user.type(
      within(drawer).getByRole('spinbutton', { name: 'Billetes de 10 VES' }),
      '{Enter}',
    );
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
  });

  it('requires cashier confirmation for denominations without an opening count', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-1', currency: 'VES', denomValue: 1, isActive: true, available: null },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '120');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));
    await user.type(screen.getByRole('spinbutton', { name: 'Billetes de 1 VES' }), '20');
    await user.click(screen.getByRole('button', { name: 'Listo' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    await user.click(
      within(drawer).getByRole('checkbox', {
        name: 'Confirmo manualmente la disponibilidad de billetes sin conteo inicial',
      }),
    );
    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));

    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
    const cobrar = screen.getByRole('button', { name: /COBRAR/ });
    expect(cobrar).toBeEnabled();

    await user.click(cobrar);
    expect(onConfirm).toHaveBeenCalled();
  });

  it('combina billetes globalmente y muestra un único ajuste documental', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-50', currency: 'VES', denomValue: 50, isActive: true, available: 1 },
      { id: 'den-10', currency: 'VES', denomValue: 10, isActive: true, available: 3 },
      { id: 'den-5', currency: 'VES', denomValue: 5, isActive: true, available: 1 },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '121.09');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    expect(within(drawer).getByText(/Menor billete disponible:/)).toHaveTextContent(/5[.,]00/);

    await user.click(within(drawer).getByRole('button', { name: 'Sugerir billetes' }));
    expect(within(drawer).getByText('Vuelto exacto').parentElement).toHaveTextContent(/21[.,]09/);
    expect(within(drawer).getByText('Cambio a entregar').parentElement).toHaveTextContent(
      /20[.,]00/,
    );
    expect(within(drawer).getByText('Ajuste por redondeo').parentElement).toHaveTextContent(
      /1[.,]09/,
    );
    expect(within(drawer).queryByText(/Paso:/)).not.toBeInTheDocument();
    expect(within(drawer).getByRole('spinbutton', { name: 'Billetes de 50 VES' })).toHaveValue(0);
    expect(within(drawer).getByRole('spinbutton', { name: 'Billetes de 10 VES' })).toHaveValue(2);
    expect(within(drawer).getByRole('spinbutton', { name: 'Billetes de 5 VES' })).toHaveValue(0);

    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /COBRAR/ }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([
        expect.objectContaining({
          currency: 'VES',
          amount: 21.09,
          denominationBreakdown: { 10: 2 },
        }),
      ]),
    );
  });

  it('bloquea Listo cuando el vuelto entregado excede el vuelto exacto', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-5', currency: 'VES', denomValue: 5, isActive: true, available: 3 },
    ];

    render(<PaymentForm onConfirm={onConfirm} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '110');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));
    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    const tickets = within(drawer).getByRole('spinbutton', { name: 'Billetes de 5 VES' });

    fireEvent.change(tickets, { target: { value: '3' } });
    expect(within(drawer).getByRole('alert')).toHaveTextContent(/no puede superar el exacto/);
    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.getByRole('dialog', { name: 'Dar vuelto' })).toBeInTheDocument();

    fireEvent.change(tickets, { target: { value: '2' } });
    expect(within(drawer).queryByRole('alert')).not.toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.queryByRole('dialog', { name: 'Dar vuelto' })).not.toBeInTheDocument();
  });

  it('limita los billetes ingresados a la disponibilidad real de caja', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-20', currency: 'VES', denomValue: 20, isActive: true, available: 2 },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '140');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));

    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    const tickets = within(drawer).getByRole('spinbutton', { name: 'Billetes de 20 VES' });
    fireEvent.change(tickets, { target: { value: '5' } });

    expect(tickets).toHaveValue(2);
    expect(within(drawer).queryByText(/por encima de lo disponible/)).not.toBeInTheDocument();
    expect(within(drawer).getByText(/Cambio a entregar/).parentElement).toHaveTextContent(
      /40[.,]00/,
    );
  });

  it('muestra el vuelto una sola vez en el resumen', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '120');

    const changeLabel = screen.getByText(
      (_, element) => element?.tagName === 'P' && (element.textContent ?? '').startsWith('Vuelto'),
    );
    expect(changeLabel).toHaveTextContent(/20[.,]00/);
    expect(changeLabel).not.toHaveTextContent('≈');
  });

  it('impide cerrar el drawer cuando la moneda no tiene denominaciones usables', async () => {
    const user = userEvent.setup();
    fixtures.pricingCurrency = { baseCurrency: 'VES', currency: 'VES' };
    fixtures.availableDenominations = [
      { id: 'den-10', currency: 'VES', denomValue: 10, isActive: true, available: 0 },
    ];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    await setReceivedAmount(user, '110');
    await user.click(screen.getByRole('button', { name: 'Dar vuelto' }));
    const drawer = screen.getByRole('dialog', { name: 'Dar vuelto' });
    expect(within(drawer).getByText(/No hay denominaciones disponibles/)).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: 'Listo' }));
    expect(screen.getByRole('dialog', { name: 'Dar vuelto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /COBRAR/ })).not.toBeInTheDocument();
  });

  it('resuelve la moneda de precios con la sucursal de la caja activa', () => {
    fixtures.cashRegisters = [{ id: 'reg-1', branchId: 'branch-1' }];

    render(<PaymentForm onConfirm={vi.fn()} onCancel={vi.fn()} isProcessing={false} />);

    expect(fixtures.pricingCurrencyCalls).toContain('branch-1');
  });
});
