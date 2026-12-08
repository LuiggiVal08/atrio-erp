import { useEffect, useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import { useForm } from '@tanstack/react-form';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import { useCashRegisters, type CashRegister } from '@/modules/cash/hooks/useCashRegisters';
import { useCreateCashRegister } from '@/modules/cash/hooks/useCreateCashRegister';
import { useUpdateCashRegister } from '@/modules/cash/hooks/useUpdateCashRegister';
import {
  useManualCashMovement,
  useOpenCashSession,
} from '@/modules/cash/hooks/useCashSession';
import { useCashCurrencyOptions } from '@/modules/cash/hooks/useCashCurrencyOptions';
import { toastService } from '@/core/services/toast-service';
import type { CashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { VirtualGrid, type GridColumn } from '@/core/components/VirtualGrid';
import { ListPage } from '@/core/components/ListPage';
import { ListPagination } from '@/core/components/ListPagination';
import { usePagination } from '@/shared/hooks/usePagination';
import { compareSortValues } from '@/shared/hooks/useTableSort';
import { Modal } from '@/core/components/Modal';
import { useNavigate } from 'react-router-dom';
import api from '@/shared/lib/api/client';
import { applyServerErrors, resolveServerErrorMessage, clearServerErrors, FormInput, FormSelect } from '@/shared/form';
import { useBranches } from '@/modules/inventory/hooks/useBranches';
import {
  cashRegisterFormSchema,
  type CashRegisterFormValues,
} from '@/shared/validation/cash-register';

const defaultValues: CashRegisterFormValues = {
  name: '',
  location: '',
  branchId: '',
  code: '',
  isActive: true,
};

interface MovementLeg {
  amount: string;
  denominations: Record<string, number>;
}

const emptyMovementLeg = (): MovementLeg => ({ amount: '', denominations: {} });
const emptyMovementLegs = (currencies: string[]): Record<string, MovementLeg> =>
  Object.fromEntries(currencies.map((currency) => [currency, emptyMovementLeg()]));

const movementTotal = (leg: MovementLeg) =>
  Object.entries(leg.denominations).reduce(
    (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
    0,
  );

export function CashRegisterListView() {
  const { t } = useTranslation();
  const { baseCurrency, currencies, denominationOptions } = useCashCurrencyOptions();
  const { data: registers, isLoading, refetch, isFetching } = useCashRegisters();
  const { data: branches = [] } = useBranches(true);
  const openSessions = useQueries({
    queries: (registers ?? []).map((register) => ({
      queryKey: ['cash-register-detail', register.id],
      queryFn: async () => {
        const response = await api.get(`/cash-payments/registers/${register.id}/detail`);
        return (response.data?.data || response.data) as CashRegisterDetail;
      },
      refetchInterval: 30_000,
    })),
  });
  const createRegister = useCreateCashRegister();
  const [editingRegisterId, setEditingRegisterId] = useState('');
  const updateRegister = useUpdateCashRegister(editingRegisterId);
  const openSession = useOpenCashSession();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [serverError, setServerError] = useState('');
  const [openingRegisterId, setOpeningRegisterId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDenominations, setOpeningDenominations] = useState<
    Record<string, Record<string, number>>
  >({});
  const [movementSessionId, setMovementSessionId] = useState('');
  const [movementType, setMovementType] = useState('TOP_UP');
  const [movementReason, setMovementReason] = useState('');
  const [movementLegs, setMovementLegs] = useState<Record<string, MovementLeg>>(
    () => emptyMovementLegs(currencies),
  );

  useEffect(() => {
    setMovementLegs((legs) => ({
      ...Object.fromEntries(currencies.map((currency) => [currency, legs[currency] ?? emptyMovementLeg()])),
      ...legs,
    }));
  }, [currencies]);

  const manualMovement = useManualCashMovement(movementSessionId);
  const movementDenominationValues = (currency: string) => denominationOptions[currency] ?? [];
  const activeMovementLegs = currencies.filter(
    (currency) => Number(movementLegs[currency]?.amount) > 0,
  );
  const hasMovementMismatch = activeMovementLegs.some(
    (currency) =>
      movementTotal(movementLegs[currency]) > 0 &&
      Math.abs(movementTotal(movementLegs[currency]) - Number(movementLegs[currency].amount)) > 0.01,
  );

  const form = useForm({
    defaultValues,
    validators: { onSubmit: cashRegisterFormSchema },
    onSubmit: async ({ value }) => {
      setServerError('');
      try {
        const payload = {
          name: value.name.trim(),
          location: value.location.trim(),
          branchId: value.branchId || undefined,
          code: value.code?.trim() || undefined,
          isActive: value.isActive,
        };
        if (editingRegisterId) {
          await updateRegister.mutateAsync(payload);
          toastService.success('Caja actualizada', 'Los datos de la caja se guardaron correctamente.');
        } else {
          await createRegister.mutateAsync(payload);
          toastService.success('Caja creada', 'La caja ya está disponible.');
        }
        form.reset(defaultValues);
        setEditingRegisterId('');
        setShowForm(false);
      } catch (error) {
        const result = applyServerErrors(form, error);
        setServerError(resolveServerErrorMessage(result, t('common.saveUnconfirmed')));
      }
    },
  });

  const toggleForm = () => {
    clearServerErrors(form);
    setServerError('');
    setEditingRegisterId('');
    form.reset(defaultValues);
    setShowForm((current) => !current);
  };

  const handleEditRegister = (register: CashRegister) => {
    clearServerErrors(form);
    setServerError('');
    setEditingRegisterId(register.id);
    setShowForm(true);
  };

  useEffect(() => {
    if (!showForm) return;
    if (!editingRegisterId) {
      form.reset(defaultValues);
      return;
    }
    const register = registers?.find((item) => item.id === editingRegisterId);
    if (!register) return;
    form.reset({
      name: register.name,
      location: register.location ?? '',
      branchId: register.branchId ?? '',
      code: register.code ?? '',
      isActive: register.isActive,
    });
  }, [editingRegisterId, showForm]);

  const handleOpenSession = async () => {
    if (!openingRegisterId) return;
    try {
      await openSession.mutateAsync({
        cashRegisterId: openingRegisterId,
        openingBalance: Number(openingBalance) || 0,
        openingDenominations,
        openingBalances: Object.entries(openingDenominations).map(([currency, denominations]) => ({
          currency,
          amount: Object.entries(denominations).reduce(
            (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
            0,
          ),
        })),
        blindClose: true,
      });
      setOpeningRegisterId('');
      setOpeningBalance('0');
      setOpeningDenominations({});
    } catch (error) {
      const message = isAxiosError<{ message?: string | string[] }>(error)
        ? error.response?.data?.message
        : undefined;
      toastService.error(
        'No se pudo abrir la caja',
        Array.isArray(message)
          ? message.join(', ')
          : message || 'Inténtalo de nuevo y verifica la respuesta del servidor.',
      );
    }
  };

  const handleStartOpening = (registerId: string) => {
    const denominations = registerDetails[registerId]?.previousClosing?.closingDenominations ?? {};
    setOpeningDenominations(structuredClone(denominations));
    const baseTotal = Object.entries(denominations[baseCurrency] ?? {}).reduce(
      (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
      0,
    );
    setOpeningBalance(String(baseTotal));
    setOpeningRegisterId(registerId);
  };

  const handleMovementDenomination = (
    currency: string,
    denomination: number,
    value: string,
  ) => {
    const current = movementLegs[currency] ?? emptyMovementLeg();
    const denominations = { ...current.denominations };
    const quantity = Math.max(0, parseInt(value, 10) || 0);
    if (quantity) denominations[String(denomination)] = quantity;
    else delete denominations[String(denomination)];
    const nextLeg: MovementLeg = {
      denominations,
      amount: String(
        Object.entries(denominations).reduce(
          (sum, [den, qty]) => sum + Number(den) * Number(qty),
          0,
        ) || 0,
      ),
    };
    setMovementLegs((legs) => ({ ...legs, [currency]: nextLeg }));
  };

  const handleManualMovement = async () => {
    if (!movementSessionId || !movementReason.trim() || !activeMovementLegs.length || hasMovementMismatch) {
      return;
    }
    const reference = `MANUAL-${Date.now()}`;
    try {
      await Promise.all(
        activeMovementLegs.map((currency) => {
          const leg = movementLegs[currency];
          return manualMovement.mutateAsync({
            movementType,
            amount: Number(leg.amount),
            currency,
            reason: movementReason.trim(),
            reference,
            denominations: Object.keys(leg.denominations).length ? leg.denominations : undefined,
          });
        }),
      );
      setMovementSessionId('');
      setMovementReason('');
      setMovementLegs(emptyMovementLegs(currencies));
      toastService.success('Movimiento registrado', 'El efectivo de la caja quedó actualizado.');
    } catch (error) {
      const message = isAxiosError<{ message?: string | string[] }>(error)
        ? error.response?.data?.message
        : undefined;
      toastService.error(
        'No se pudo registrar el movimiento',
        Array.isArray(message)
          ? message.join(', ')
          : message || 'Inténtalo de nuevo y verifica la respuesta del servidor.',
      );
    }
  };

  const currencySummary = (amounts: Array<{ currency: string; amount: number }>) =>
    amounts
      .filter(({ amount }) => amount !== 0)
      .map(({ currency, amount }) => formatMoney(amount, currency))
      .join(' · ');

  const previousCashSummary = (registerId: string) => {
    const denominations = registerDetails[registerId]?.previousClosing?.closingDenominations;
    if (!denominations) return '';
    return currencySummary(
      Object.entries(denominations).map(([currency, denominationsByValue]) => ({
        currency,
        amount: Object.entries(denominationsByValue).reduce(
          (sum, [denomination, quantity]) => sum + Number(denomination) * Number(quantity),
          0,
        ),
      })),
    );
  };

  const registerDetails = Object.fromEntries(
    (registers ?? []).map((register, index) => [register.id, openSessions[index]?.data]),
  );
  const openingRegister = registers?.find((register) => register.id === openingRegisterId);
  const openingPreviousClosing = registerDetails[openingRegisterId]?.previousClosing;

  const handleOpeningDenomination = (currency: string, denomination: number, value: string) => {
    const next = structuredClone(openingDenominations);
    next[currency] = { ...(next[currency] ?? {}) };
    next[currency][String(denomination)] = Math.max(0, parseInt(value, 10) || 0);
    setOpeningDenominations(next);
    if (currency === baseCurrency) {
      const baseTotal = Object.entries(next[baseCurrency] ?? {}).reduce(
        (sum, [den, quantity]) => sum + Number(den) * Number(quantity),
        0,
      );
      setOpeningBalance(String(baseTotal));
    }
  };

  
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const sortedRows = useMemo(() => {
    if (!sortColumn) return registers ?? [];
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...registers ?? []].sort((a: any, b: any) => dir * compareSortValues(a?.[sortColumn], b?.[sortColumn]));
  }, [registers ?? [], sortColumn, sortDirection]);
const pagination = usePagination(sortedRows, { resetKey: `${sortColumn}|${sortDirection}` });

  const columns: GridColumn<CashRegister>[] = [
    { key: 'name', label: 'Caja', sortable: true },
    {
      key: 'branchName',
      label: 'Sucursal / código',
      width: 180,
      render: (_value, row) => (
        <div>
          <p className="truncate text-xs text-text-primary">{row.branchName ?? '—'}</p>
          <p className="text-[10px] text-text-secondary">{row.code ?? '—'}</p>
        </div>
      ),
    },
    { key: 'location', label: 'Ubicación', width: 180, render: (value) => String(value || '-') },
    {
      key: 'balance',
      label: 'Saldos por moneda',
      width: 210,
      render: (_value, row) => {
        const detail = registerDetails[row.id];
        const byCurrency = new Map<string, number>();
        [...(detail?.totals.cashByCurrency ?? []), ...(detail?.totals.digitalByCurrency ?? [])].forEach(
          ({ currency, amount }) => byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + amount),
        );
        const summary = currencySummary(
          [...byCurrency].map(([currency, amount]) => ({ currency, amount })),
        );
        return (
          <div className="min-w-0">
            <p className="truncate text-xs text-text-primary">
              {detail ? summary || formatMoney(Number(row.balance || 0), baseCurrency) : 'Cargando…'}
            </p>
            <p className="text-[10px] text-text-secondary">Efectivo + pagos digitales</p>
          </div>
        );
      },
    },
    {
      key: 'cashAvailable',
      label: 'Efectivo disponible',
      width: 250,
      render: (_value, row) => {
        const detail = registerDetails[row.id];
        const session = detail?.session;
        const summary = session
          ? currencySummary(detail.totals.cashByCurrency)
          : previousCashSummary(row.id);
        return (
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-text-primary">
              {detail
                ? summary || formatMoney(Number(row.balance || 0), baseCurrency)
                : 'Cargando saldo…'}
            </p>
            <p className="text-[10px] text-text-secondary">
              {session
                ? 'En turno abierto'
                : summary
                  ? 'Conteo del último cierre'
                  : 'Saldo contable · sin desglose físico'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'registerStatus',
      label: 'Estado',
      width: 150,
      render: (_value, row) => {
        const detail = registerDetails[row.id];
        if (!row.isActive) return 'Inactiva';
        if (!detail) return 'Cargando…';
        return detail.session
          ? `Abierta${detail.session.user?.name ? ` · ${detail.session.user.name}` : ''}`
          : 'Disponible';
      },
    },
    {
      key: 'actions',
      label: '',
      width: 300,
      align: 'right',
      render: (_value, row) => {
        const detail = registerDetails[row.id];
        const session = detail?.session;
        if (session) {
          return (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleEditRegister(row)}
                className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => setMovementSessionId(session.id)}
                className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
              >
                {t('cash.manualMovement')}
              </button>
              <button
                type="button"
                onClick={() => navigate(`/cash/sessions/${session.id}`)}
                className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-on-accent hover:opacity-90"
              >
                {t('cash.closeAndCount')}
              </button>
            </div>
          );
        }
        if (!row.isActive) {
          return (
            <button
              type="button"
              onClick={() => handleEditRegister(row)}
              className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
            >
              Editar / reactivar
            </button>
          );
        }
        if (!detail) return <span className="text-xs text-text-secondary">Cargando caja…</span>;
        return (
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => handleEditRegister(row)}
              className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-text-secondary hover:border-accent hover:text-accent"
            >
              Editar
            </button>
            <button
              type="button"
              onClick={() => handleStartOpening(row.id)}
              disabled={openSession.isPending}
              className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:opacity-90"
            >
              {t('cash.openSession')}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <ListPage
        title={t('cash.registers')}
        subtitle={t('cash.registersSubtitle')}
        contentClassName="gap-4"
        onRefresh={refetch}
        refreshing={isFetching}
        pagination={
          <ListPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        }
        actions={
          <button
            onClick={toggleForm}
            className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
          >
            + {t('common.create')}
          </button>
        }
      >
        {showForm && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
            className="shrink-0 rounded-lg border border-border bg-surface p-3"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-text-primary">
                {editingRegisterId ? 'Editar caja' : t('common.create')}
              </p>
              {editingRegisterId && (
                <button
                  type="button"
                  onClick={toggleForm}
                  className="text-xs text-text-secondary hover:text-accent"
                >
                  Cancelar edición
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <FormInput
                form={form}
                name="name"
                placeholder="Nombre de la caja"
                required
                className="flex-1"
              />
              <FormSelect
                form={form}
                name="branchId"
                placeholder="Sucursal (opcional)"
                options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
                className="w-44"
              />
              <FormInput
                form={form}
                name="code"
                placeholder="Código"
                className="w-24"
              />
              <FormInput
                form={form}
                name="location"
                placeholder="Ubicación"
                className="w-44"
              />
              <form.Subscribe selector={(state) => state.values.isActive}>
                {(isActive) => (
                  <label className="flex items-center gap-2 text-xs text-text-secondary">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(event) => form.setFieldValue('isActive', event.target.checked)}
                      className="h-4 w-4 rounded border-border"
                    />
                    Activa
                  </label>
                )}
              </form.Subscribe>
              <button
                type="submit"
                disabled={createRegister.isPending || updateRegister.isPending}
                className="rounded-lg bg-accent min-h-10 px-5 py-2.5 text-sm font-semibold text-on-accent disabled:opacity-50"
              >
                {t('common.save')}
              </button>
            </div>
            {serverError && (
              <p role="alert" className="mt-2 text-xs text-error">
                {serverError}
              </p>
            )}
          </form>
        )}
        <VirtualGrid
          data={pagination.pageItems} onSort={(col, dir) => { setSortColumn(String(col)); setSortDirection(dir); }} sortColumn={sortColumn ?? undefined} sortDirection={sortDirection}
          columns={columns}
          loading={isLoading}
          emptyMessage="No hay cajas"
        />
      </ListPage>

      <Modal
        open={!!openingRegisterId}
        onClose={() => setOpeningRegisterId('')}
        title={`Revisar caja${openingRegister ? ` · ${openingRegister.name}` : ''}`}
        size="xl"
      >
        <div className="grid gap-4">
          <div className="rounded-lg border border-border bg-canvas p-3">
            <p className="text-sm font-semibold text-text-primary">Efectivo para recibir</p>
            <p className="mt-1 text-xs text-text-secondary">
              {previousCashSummary(openingRegisterId) ||
                `${formatMoney(Number(openingRegister?.balance ?? 0), baseCurrency)} · saldo contable, sin conteo por denominación`}
            </p>
            {openingPreviousClosing?.closedAt && (
              <p className="mt-1 text-[11px] text-text-secondary">
                Conteo del {new Date(openingPreviousClosing.closedAt).toLocaleString('es-VE')}
              </p>
            )}
            <p className="mt-2 text-xs text-text-secondary">
              Revisa el efectivo físicamente y ajusta las denominaciones antes de asumir el turno.
            </p>
          </div>
          <div>
            <div className="mb-2">
              <p className="text-sm font-semibold text-text-primary">Denominaciones iniciales</p>
              <p className="mt-0.5 text-xs text-text-secondary">
                Se cargaron desde el último cierre; ajusta si hubo cambios.
              </p>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
              {currencies.map((currency) => (
                <div key={currency} className="rounded-lg border border-border p-3">
                  <p className="mb-2 text-xs font-semibold text-text-primary">{currency}</p>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(62px,1fr))] gap-2">
                    {movementDenominationValues(currency).map((denomination) => (
                      <label
                        key={denomination}
                        className="grid gap-1 text-[11px] text-text-secondary"
                      >
                        {denomination.toLocaleString('es-VE')}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={openingDenominations[currency]?.[String(denomination)] || ''}
                          onChange={(event) =>
                            handleOpeningDenomination(currency, denomination, event.target.value)
                          }
                          className="min-w-0 w-full rounded border border-border bg-surface px-1.5 py-1 text-right text-sm tabular-nums text-text-primary"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <label className="grid gap-1 text-xs font-medium text-text-secondary">
            Fondo inicial
            <input
              type="number"
              min="0"
              step="0.01"
              value={openingBalance}
              onChange={(event) => setOpeningBalance(event.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setOpeningRegisterId('')}
              className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
            >
              Cancelar
            </button>
            <button
              onClick={handleOpenSession}
              disabled={openSession.isPending}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
            >
              Asumir responsabilidad
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!movementSessionId}
        onClose={() => {
          setMovementSessionId('');
          setMovementReason('');
          setMovementLegs(emptyMovementLegs(currencies));
        }}
        title="Movimiento manual de efectivo"
        size="xl"
      >
        <div className="grid gap-4">
          <label className="grid gap-1 text-xs font-medium text-text-secondary">
            Tipo de movimiento
            <select
              value={movementType}
              onChange={(event) => setMovementType(event.target.value)}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              <option value="TOP_UP">Ingreso / reposición</option>
              <option value="WITHDRAWAL">Retiro</option>
              <option value="DROP">Depósito / bajado</option>
              <option value="PETTY_CASH_EXPENSE">Gasto de caja chica</option>
            </select>
          </label>
          <p className="rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-text-secondary">
            La caja es multi-moneda: registra el efectivo que entra o sale en cada moneda. Puedes
            cargar varias monedas en el mismo movimiento.
          </p>
          <label className="grid gap-1 text-xs font-medium text-text-secondary">
            Motivo
            <input
              value={movementReason}
              onChange={(event) => setMovementReason(event.target.value)}
              placeholder="Ej. reposición de cambio"
              className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            />
          </label>
          <div className="grid gap-3">
            <div>
              <p className="text-sm font-semibold text-text-primary">Desglose físico de billetes</p>
              <p className="text-xs text-text-secondary">
                Registra cuántos billetes entran o salen físicamente de la caja por moneda.
              </p>
            </div>
            {currencies.map((currency) => {
              const leg = movementLegs[currency] ?? emptyMovementLeg();
              const total = movementTotal(leg);
              return (
                <div key={currency} className="rounded-lg border border-border bg-canvas p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-text-primary">{currency}</p>
                    <label className="flex items-center gap-2 text-[11px] text-text-secondary">
                      Monto
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={leg.amount}
                        onChange={(event) =>
                          setMovementLegs((legs) => ({
                            ...legs,
                            [currency]: { ...legs[currency], amount: event.target.value },
                          }))
                        }
                        className="w-28 rounded border border-border bg-surface px-2 py-1 text-right text-sm tabular-nums text-text-primary"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-[repeat(auto-fit,minmax(74px,1fr))] gap-2">
                    {movementDenominationValues(currency).map((denomination) => (
                      <label
                        key={denomination}
                        className="grid gap-1 text-[11px] text-text-secondary"
                      >
                        {denomination.toLocaleString('es-VE')}
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={leg.denominations[String(denomination)] || ''}
                          onChange={(event) =>
                            handleMovementDenomination(currency, denomination, event.target.value)
                          }
                          className="min-w-0 w-full rounded border border-border bg-surface px-1.5 py-1 text-right text-sm tabular-nums text-text-primary"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-end text-xs text-text-secondary">
                    Total desglose: {formatMoney(total, currency)}
                  </div>
                  {total > 0 && Math.abs(total - Number(leg.amount)) > 0.01 && (
                    <p className="mt-1 text-right text-xs text-error">
                      El desglose no coincide con el monto en {currency}.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setMovementSessionId('');
                setMovementReason('');
                setMovementLegs(emptyMovementLegs(currencies));
              }}
              className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
            >
              Cancelar
            </button>
            <button
              onClick={handleManualMovement}
              disabled={
                manualMovement.isPending ||
                !movementReason.trim() ||
                !activeMovementLegs.length ||
                hasMovementMismatch
              }
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
            >
              Registrar movimiento
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
