import { Drawer } from '@heroui/react';
import { isAxiosError } from 'axios';
import { ArrowDownLeft, ArrowUpRight, Search, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

import { CardSkeleton } from '@/core/components/CardSkeleton';
import {
  useAccountMovements,
  useCreateAccountOutflow,
  type AccountKind,
} from '@/modules/cash/hooks/useAccountMovements';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';

interface AccountDetailDrawerProps {
  kind: AccountKind;
  accountId: string | null;
  isOpen: boolean;
  onClose: () => void;
}

const startOfDayIso = (value: string) =>
  value ? new Date(`${value}T00:00:00.000`).toISOString() : undefined;

const endOfDayIso = (value: string) =>
  value ? new Date(`${value}T23:59:59.999`).toISOString() : undefined;

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function AccountOutflowForm({
  kind,
  accountId,
  currency,
  onClose,
}: {
  kind: AccountKind;
  accountId: string;
  currency: string;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const createOutflow = useCreateAccountOutflow(kind, accountId);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('El monto debe ser mayor a cero.');
      return;
    }

    try {
      await createOutflow.mutateAsync({
        amount: numericAmount,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (submitError) {
      setError(getOutflowErrorMessage(submitError));
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
      <p className="text-sm font-semibold text-text-primary">Registrar salida</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs font-medium text-text-secondary">
          Monto en {currency}
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-text-primary"
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-text-secondary">
          Concepto
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Retiro del encargado"
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted"
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={createOutflow.isPending || !amount}
          className="rounded-lg bg-error px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {createOutflow.isPending ? 'Registrando…' : 'Registrar salida'}
        </button>
      </div>
    </form>
  );
}

function getOutflowErrorMessage(error: unknown) {
  if (!isAxiosError<{ message?: string | string[] }>(error))
    return 'No se pudo registrar la salida.';
  const message = error.response?.data?.message;
  return Array.isArray(message) ? message.join(', ') : message || 'No se pudo registrar la salida.';
}

export function AccountDetailDrawer({
  kind,
  accountId,
  isOpen,
  onClose,
}: AccountDetailDrawerProps) {
  const { t, locale } = useTranslation();
  const [reference, setReference] = useState('');
  const [debouncedReference, setDebouncedReference] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showOutflow, setShowOutflow] = useState(false);
  const { data, isLoading } = useAccountMovements(kind, isOpen ? accountId : null, {
    reference: debouncedReference,
    from: startOfDayIso(fromDate),
    to: endOfDayIso(toDate),
  });

  useEffect(() => {
    setReference('');
    setDebouncedReference('');
    setFromDate('');
    setToDate('');
    setShowOutflow(false);
  }, [accountId, isOpen]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedReference(reference.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [reference]);

  const dateFormatter = new Intl.DateTimeFormat(locale || 'es', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  return (
    <Drawer.Root isOpen={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Drawer.Backdrop isDismissable>
        <Drawer.Content placement="right">
          <Drawer.Dialog className="flex h-full w-full flex-col bg-overlay p-0 sm:w-[640px]">
            <Drawer.Header className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
              <div className="min-w-0">
                <Drawer.Heading className="truncate font-brand text-base font-extrabold text-text-primary">
                  {data?.account.name ?? t('cash.bankAccounts.detailTitle')}
                </Drawer.Heading>
                {data && (
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {t('cash.bankAccounts.currentBalance')}:{' '}
                    <span className="font-semibold text-text-primary">
                      {formatMoney(data.account.balance, data.account.currency)}
                    </span>
                  </p>
                )}
              </div>
              <Drawer.CloseTrigger
                aria-label={t('common.close')}
                className="rounded-md p-1.5 text-text-secondary hover:bg-surface-hover hover:text-text-primary"
              >
                <X size={16} aria-hidden="true" />
              </Drawer.CloseTrigger>
            </Drawer.Header>

            <Drawer.Body className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <div className="relative mb-4">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                  aria-hidden="true"
                />
                <input
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder={t('cash.bankAccounts.searchReference')}
                  aria-label={t('cash.bankAccounts.searchReference')}
                  className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-9 text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-accent"
                />
                {reference && (
                  <button
                    type="button"
                    onClick={() => setReference('')}
                    aria-label={t('common.clear')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:bg-surface-hover hover:text-text-primary"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="mb-4 flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-[11px] font-medium text-text-secondary">
                  {t('cash.bankAccounts.fromDate')}
                  <input
                    type="date"
                    value={fromDate}
                    max={toDate || undefined}
                    onChange={(event) => setFromDate(event.target.value)}
                    className="rounded-lg border border-border bg-surface px-2 py-2 text-xs text-text-primary outline-none focus:border-accent"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px] font-medium text-text-secondary">
                  {t('cash.bankAccounts.toDate')}
                  <input
                    type="date"
                    value={toDate}
                    min={fromDate || undefined}
                    onChange={(event) => setToDate(event.target.value)}
                    className="rounded-lg border border-border bg-surface px-2 py-2 text-xs text-text-primary outline-none focus:border-accent"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const today = toDateInputValue(new Date());
                    setFromDate(today);
                    setToDate(today);
                  }}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                >
                  {t('cash.bankAccounts.today')}
                </button>
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary"
                  >
                    {t('cash.bankAccounts.clearDates')}
                  </button>
                )}
              </div>
              {data?.account.isActive && accountId && (
                <div className="mb-4 rounded-lg border border-border bg-canvas p-3">
                  {showOutflow ? (
                    <AccountOutflowForm
                      kind={kind}
                      accountId={accountId}
                      currency={data.account.currency}
                      onClose={() => setShowOutflow(false)}
                    />
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs text-text-secondary">
                        Registra una salida o retiro de esta{' '}
                        {kind === 'BANK' ? 'cuenta' : 'billetera'}.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowOutflow(true)}
                        className="shrink-0 rounded-lg border border-error/40 px-3 py-2 text-xs font-semibold text-error hover:bg-error/10"
                      >
                        Registrar salida
                      </button>
                    </div>
                  )}
                </div>
              )}
              {isLoading ? (
                <CardSkeleton lines={8} />
              ) : !data || data.movements.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-sm text-text-secondary">
                  {debouncedReference || fromDate || toDate
                    ? t('cash.bankAccounts.noFilterMatches')
                    : t('cash.bankAccounts.noMovements')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-[11px] uppercase tracking-wide text-text-secondary">
                        <th className="py-2 pr-3 font-medium">
                          {t('cash.bankAccounts.movementDate')}
                        </th>
                        <th className="py-2 pr-3 font-medium">
                          {t('cash.bankAccounts.movementType')}
                        </th>
                        <th className="py-2 pr-3 text-right font-medium">
                          {t('cash.bankAccounts.movementAmount')}
                        </th>
                        <th className="py-2 pr-3 font-medium">
                          {t('cash.bankAccounts.movementReference')}
                        </th>
                        <th className="py-2 text-right font-medium">
                          {t('cash.bankAccounts.movementBalance')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.movements.map((movement) => {
                        const isIn = movement.type === 'in';
                        const Icon = isIn ? ArrowDownLeft : ArrowUpRight;
                        const primaryReference =
                          movement.paymentReference ||
                          movement.reference ||
                          movement.description ||
                          movement.referenceType ||
                          movement.paymentMethod ||
                          '—';
                        const secondaryReference =
                          movement.paymentReference &&
                          movement.documentNumber &&
                          movement.documentNumber !== movement.paymentReference
                            ? movement.documentNumber
                            : null;
                        return (
                          <tr key={movement.id} className="border-b border-border/60">
                            <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-text-secondary">
                              {dateFormatter.format(new Date(movement.createdAt))}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  isIn ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                                }`}
                              >
                                <Icon size={11} aria-hidden="true" />
                                {isIn
                                  ? t('cash.bankAccounts.movementIn')
                                  : t('cash.bankAccounts.movementOut')}
                              </span>
                            </td>
                            <td
                              className={`whitespace-nowrap py-2.5 pr-3 text-right font-semibold ${
                                isIn ? 'text-success' : 'text-error'
                              }`}
                            >
                              {isIn ? '+' : '−'}
                              {formatMoney(movement.accountAmount, movement.currency)}
                            </td>
                            <td className="max-w-[180px] py-2.5 pr-3 text-xs text-text-secondary">
                              <p className="truncate" title={primaryReference}>
                                {primaryReference}
                              </p>
                              {secondaryReference && (
                                <p
                                  className="truncate text-[10px] text-text-muted"
                                  title={secondaryReference}
                                >
                                  {t('cash.bankAccounts.documentNumber')}: {secondaryReference}
                                </p>
                              )}
                            </td>
                            <td className="whitespace-nowrap py-2.5 text-right text-xs font-medium text-text-primary">
                              {formatMoney(movement.balanceAfter, movement.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer.Root>
  );
}
