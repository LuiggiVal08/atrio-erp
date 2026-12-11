import type { AnyReactForm } from '@/shared/form';
import { FormInput, FormSelect, type FormSelectOption } from '@/shared/form';
import { paymentDestinationOptions, paymentMethodOptions } from '@/shared/validation/services';

interface Props {
  form: AnyReactForm;
  currencyOptions: FormSelectOption[];
  registerOptions: FormSelectOption[];
  bankOptions: FormSelectOption[];
  walletOptions: FormSelectOption[];
  labels: {
    amount: string;
    currency: string;
    paymentMethod: string;
    destination: string;
    reference: string;
    cashRegister: string;
    bankAccount: string;
    wallet: string;
    externalHint: string;
  };
}

const methodLabels: Record<string, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
  mobile_payment: 'Pago móvil',
  digital: 'Digital',
  point: 'Punto de venta',
  other: 'Otro',
  external: 'Externo (dueño/encargado)',
};

const destinationLabels: Record<string, string> = {
  CASH_DRAWER: 'Caja',
  BANK_ACCOUNT: 'Cuenta bancaria',
  WALLET: 'Billetera',
  EXTERNAL: 'Externo (dueño/encargado)',
};

export function PaymentFields({
  form,
  currencyOptions,
  registerOptions,
  bankOptions,
  walletOptions,
  labels,
}: Props) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <FormInput
        form={form}
        name="amount"
        label={labels.amount}
        type="number"
        min={0.01}
        step="0.01"
        required
      />
      <FormSelect
        form={form}
        name="currency"
        label={labels.currency}
        options={currencyOptions}
        required
      />
      <FormSelect
        form={form}
        name="paymentMethod"
        label={labels.paymentMethod}
        options={paymentMethodOptions.map((value) => ({ value, label: methodLabels[value] }))}
        required
      />
      <form.Subscribe selector={(state: any) => state.values.destinationType as string}>
        {(destinationType) => (
          <>
            <FormSelect
              form={form}
              name="destinationType"
              label={labels.destination}
              options={paymentDestinationOptions.map((value) => ({
                value,
                label: destinationLabels[value],
              }))}
              required
            />
            {destinationType === 'CASH_DRAWER' && (
              <FormSelect
                form={form}
                name="cashRegisterId"
                label={labels.cashRegister}
                options={registerOptions}
                placeholder="Seleccione caja"
                required
              />
            )}
            {destinationType === 'BANK_ACCOUNT' && (
              <FormSelect
                form={form}
                name="destinationId"
                label={labels.bankAccount}
                options={bankOptions}
                placeholder="Seleccione cuenta"
                required
              />
            )}
            {destinationType === 'WALLET' && (
              <FormSelect
                form={form}
                name="destinationId"
                label={labels.wallet}
                options={walletOptions}
                placeholder="Seleccione billetera"
                required
              />
            )}
            {destinationType === 'EXTERNAL' && (
              <p className="self-center rounded-lg border border-border bg-surface-muted p-3 text-xs text-text-secondary">
                {labels.externalHint}
              </p>
            )}
          </>
        )}
      </form.Subscribe>
      <form.Subscribe
        selector={(state: any) => ({
          paymentMethod: state.values.paymentMethod as string,
          destinationType: state.values.destinationType as string,
        })}
      >
        {({ paymentMethod, destinationType }) =>
          paymentMethod !== 'external' && destinationType !== 'EXTERNAL' ? (
            <FormInput
              form={form}
              name="paymentReference"
              label={labels.reference}
              maxLength={120}
            />
          ) : null
        }
      </form.Subscribe>
    </div>
  );
}
