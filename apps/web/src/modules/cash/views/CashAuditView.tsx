import { Banknote } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { CashTurnSummary, type MovementGroup } from '@/modules/cash/components/CashTurnSummary';
import { useTranslation } from '@/shared/hooks/useTranslation';
import api from '@/shared/lib/api/client';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';

type MovementFilter = 'all' | 'cash' | 'digital';
import { useForm, useStore } from '@tanstack/react-form';
import { useEffect, useMemo, useState } from 'react';

import { useAuthStore } from '@/core/auth/store';
import { Drawer } from '@/core/components/Drawer';
import { AuditStartDrawer } from '@/modules/cash/components/AuditStartDrawer';
import { CashSessionReportsModal } from '@/modules/cash/components/CashSessionReportsModal';
import { useCashCurrencyOptions } from '@/modules/cash/hooks/useCashCurrencyOptions';
import { useCreateCashMovement } from '@/modules/cash/hooks/useCashMovements';
import { useCashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { usePosSessions } from '@/modules/sales/hooks/usePosSessions';
import { FormInput, FormSelect, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { cashMovementSchema, type CashMovementValues } from '@/shared/validation/cash-movement';

export function CashAuditView() {
  const { locale } = useTranslation();
  const navigate = useNavigate();
  const { data: registers = [] } = useCashRegisters();
  const { data: posSessions = [] } = usePosSessions();
  const currentUser = useAuthStore((state) => state.user);
  const [registerId, setRegisterId] = useState('');
  const [movementGroup, setMovementGroup] = useState<MovementGroup>('cash');
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');
  const [showAuditDrawer, setShowAuditDrawer] = useState(false);
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [reportsSession, setReportsSession] = useState<{ id: string; label: string } | null>(null);
  const [movementReceipt, setMovementReceipt] = useState<File | null>(null);
  const [movementExchangeRate, setMovementExchangeRate] = useState('1');
  const [movementError, setMovementError] = useState('');
  const selectedRegister = registers.find((item) => item.id === registerId);
  const { data: registerDetail } = useCashRegisterDetail(registerId || null);
  const movementMutation = useCreateCashMovement(registerId);
  const baseCurrency = useBaseCurrency();
  const { data: rates = [] } = useCurrencyRates();
  const { currencies: handledCurrencies } = useCashCurrencyOptions();
  const currencyOptions = useMemo(
    () =>
      getCurrencyOptions(locale || 'es').filter((option) =>
        handledCurrencies.includes(option.value),
      ),
    [handledCurrencies, locale],
  );

  const openZReport = async (closedSessionId: string) => {
    try {
      const res = await api.get(`/cash-payments/sessions/${closedSessionId}/reports`);
      const reports = (res.data?.data || res.data || []) as Array<{ id: string; type: string }>;
      const zReport = reports.find((report) => report.type === 'Z');
      if (zReport?.id) {
        navigate(`/cash/reports/${zReport.id}`);
        return;
      }
    } catch {
      // Fall back to printing the current view for legacy sessions without a stored Z.
    }
    window.print();
  };

  const movementForm = useForm({
    defaultValues: {
      type: 'out',
      amount: undefined,
      currency: baseCurrency,
      description: '',
      category: 'Caja chica',
    } as CashMovementValues,
    validators: { onSubmit: cashMovementSchema },
    onSubmit: async ({ value }) => {
      setMovementError('');
      if (!registerId) return;
      try {
        await movementMutation.mutateAsync({
          type: value.type,
          amount: value.amount ?? 0,
          description: value.description.trim(),
          currency: value.currency,
          exchangeRate: Number(movementExchangeRate) || 1,
          category: value.type === 'out' ? value.category : undefined,
          receiptName: movementReceipt?.name,
        });
        movementForm.setFieldValue('amount', undefined);
        movementForm.setFieldValue('description', '');
        setMovementReceipt(null);
        setShowMovementModal(false);
      } catch (error) {
        const result = applyServerErrors(movementForm, error);
        setMovementError(resolveServerErrorMessage(result, 'No se pudo registrar el movimiento.'));
      }
    },
  });

  const movementType = useStore(movementForm.store, (state) => state.values.type);
  const movementCurrency = useStore(movementForm.store, (state) => state.values.currency);
  const movementAmount = useStore(movementForm.store, (state) => state.values.amount);
  const movementDescription = useStore(movementForm.store, (state) => state.values.description);

  useEffect(() => {
    if (registerId || !currentUser?.id) return;
    const ownOpenSession = posSessions.find(
      (session) => session.status === 'open' && session.userId === currentUser.id,
    );
    const firstOpenSession = posSessions.find((session) => session.status === 'open');
    if (ownOpenSession) setRegisterId(ownOpenSession.cashRegisterId);
    else if (firstOpenSession) setRegisterId(firstOpenSession.cashRegisterId);
  }, [currentUser?.id, posSessions, registerId]);

  useEffect(() => {
    const from = normalizeCurrency(movementCurrency);
    const base = baseCurrency;
    if (from === base) {
      setMovementExchangeRate('1');
      return;
    }
    const direct = rates
      .filter(
        (rate) =>
          normalizeCurrency(rate.fromCurrency) === from &&
          normalizeCurrency(rate.toCurrency) === base,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const inverse = rates
      .filter(
        (rate) =>
          normalizeCurrency(rate.fromCurrency) === base &&
          normalizeCurrency(rate.toCurrency) === from,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (direct?.rate > 0) setMovementExchangeRate(String(direct.rate));
    else if (inverse?.rate > 0) setMovementExchangeRate(String(1 / inverse.rate));
    else setMovementExchangeRate('');
  }, [movementCurrency, baseCurrency, rates]);

  const handleStartAudit = () => {
    const openSession = posSessions.find(
      (session) => session.status === 'open' && session.cashRegisterId === registerId,
    );
    setShowAuditDrawer(false);
    if (openSession) navigate(`/cash/sessions/${openSession.id}`);
  };

  const handleOpenConteo = () => {
    const openSession = posSessions.find(
      (session) => session.status === 'open' && session.cashRegisterId === registerId,
    );
    if (openSession) {
      navigate(`/cash/sessions/${openSession.id}`);
      return;
    }
    setShowAuditDrawer(true);
  };

  const movementMethodLabels: Record<string, string> = {
    cash: 'Efectivo',
    card: 'Tarjeta',
    point: 'Punto',
    mobile_payment: 'Pago móvil',
    digital: 'Billetera',
    transfer: 'Transferencia',
    wallet: 'Billetera',
  };
  const allMovements = registerDetail?.movements ?? [];
  const visibleMovements = allMovements.filter((movement) => {
    if (movementFilter === 'all') return true;
    if (movementFilter === 'cash') return movement.paymentMethod === 'cash';
    return movement.paymentMethod !== 'cash';
  });
  const session = registerDetail?.session;
  const openedAt = session?.openedAt;
  const openedAtLabel = openedAt ? new Date(openedAt).toLocaleString('es-VE') : '—';
  const responsibleName = session?.user?.name || session?.user?.email || '—';
  const registerLabel = selectedRegister?.name || 'Seleccionar caja';
  const selectedRegisterLabel = selectedRegister?.name
    ? `${selectedRegister.name}${selectedRegister.location ? ` - ${selectedRegister.location}` : ''}`
    : registerLabel;

  return (
    <div className="flex h-full w-full flex-col">
      <div className="w-full border-b border-border px-6 py-3">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <label className="min-w-[240px] flex-1">
              <span className="sr-only">Seleccionar caja</span>
              <select
                aria-label="Seleccionar caja"
                value={registerId}
                onChange={(event) => setRegisterId(event.target.value)}
                className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-sm font-semibold text-text-primary outline-none focus:border-accent"
              >
                <option value="">{selectedRegisterLabel || registerLabel}</option>
                {registers.map((register) => (
                  <option key={register.id} value={register.id}>
                    {register.name}
                    {register.location ? ` - ${register.location}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                session ? 'bg-success/10 text-success' : 'bg-surface-hover text-text-secondary'
              }`}
            >
              ● {session ? 'Turno abierto' : 'Sin turno abierto'}
            </span>
            <span className="text-xs text-text-secondary">Responsable: {responsibleName}</span>
            <span className="text-xs text-text-secondary">Apertura: {openedAtLabel}</span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMovementModal(true)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent hover:text-accent"
            >
              Registrar movimiento
            </button>
            <button
              type="button"
              onClick={() => setShowAuditDrawer(true)}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90"
            >
              + Abrir conteo / Arquear
            </button>
          </div>
        </div>
      </div>
      <div className="w-full flex-1 overflow-auto p-6">
        <div className="flex w-full flex-col gap-6">
          <CashTurnSummary
            detail={registerDetail}
            isLoading={false}
            movementGroup={movementGroup}
            onMovementGroupChange={setMovementGroup}
            section="kpis"
          />
          <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-2">
            <CashTurnSummary
              detail={registerDetail}
              isLoading={false}
              movementGroup={movementGroup}
              onMovementGroupChange={setMovementGroup}
              onOpenConteo={handleOpenConteo}
              section="summary"
            />
            <div className="space-y-4">
              <section className="rounded-xl border border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-sm font-semibold text-text-primary">
                      Movimientos del turno
                    </h2>
                    <span className="text-xs tabular-nums text-text-secondary">
                      {visibleMovements.length} movimientos
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Filtrar movimientos"
                    className="inline-flex shrink-0 rounded-lg border border-border bg-surface p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      aria-pressed={movementFilter === 'all'}
                      onClick={() => setMovementFilter('all')}
                      className="min-h-9 rounded-md px-3 py-1.5 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      aria-pressed={movementFilter === 'cash'}
                      onClick={() => setMovementFilter('cash')}
                      className="min-h-9 rounded-md px-3 py-1.5 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
                    >
                      Efectivo
                    </button>
                    <button
                      type="button"
                      aria-pressed={movementFilter === 'digital'}
                      onClick={() => setMovementFilter('digital')}
                      className="min-h-9 rounded-md px-3 py-1.5 font-medium transition-colors aria-pressed:bg-accent aria-pressed:text-on-accent"
                    >
                      Digitales
                    </button>
                  </div>
                </div>
                <div className="max-h-72 overflow-auto p-2">
                  {!registerId && (
                    <p className="py-8 text-center text-sm text-text-secondary">
                      Seleccione una caja.
                    </p>
                  )}
                  {registerId && !registerDetail && (
                    <p className="py-8 text-center text-sm text-text-secondary">
                      Cargando movimientos...
                    </p>
                  )}
                  {registerDetail && visibleMovements.length === 0 && (
                    <p className="py-8 text-center text-sm text-text-secondary">
                      No hay movimientos en el turno abierto.
                    </p>
                  )}
                  {visibleMovements.map((movement) => (
                    <div
                      key={movement.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-border px-3 py-3 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text-primary">
                          {movement.description ||
                            (movement.type === 'in' ? 'Ingreso de caja' : 'Salida de caja')}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
                          <span>
                            {movementMethodLabels[movement.paymentMethod] ?? movement.paymentMethod}
                          </span>
                          <span>{new Date(movement.createdAt).toLocaleString()}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-sm font-semibold tabular-nums ${
                            movement.type === 'out' ? 'text-error' : 'text-success'
                          }`}
                        >
                          {movement.type === 'out' ? '-' : '+'}
                          {formatMoney(movement.amount, movement.currency)}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-text-secondary">
                          Base: {formatMoney(movement.baseAmount, baseCurrency)}
                        </p>
                        {!!movement.igtfAmount && (
                          <p className="mt-0.5 text-xs tabular-nums text-text-secondary">
                            IGTF: {formatMoney(movement.igtfAmount, baseCurrency)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-xl border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border px-5 py-3">
                  <h2 className="text-sm font-semibold text-text-primary">Historial de cierres</h2>
                  <span className="text-xs text-text-secondary">
                    {
                      posSessions.filter(
                        (session) =>
                          session.status === 'closed' &&
                          (!registerId || session.cashRegisterId === registerId),
                      ).length
                    }{' '}
                    cierres
                  </span>
                </div>
                <div className="max-h-64 overflow-auto p-2">
                  {posSessions
                    .filter(
                      (session) =>
                        session.status === 'closed' &&
                        (!registerId || session.cashRegisterId === registerId),
                    )
                    .map((session) => (
                      <div
                        key={session.id}
                        className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border px-3 py-3 last:border-b-0"
                      >
                        <div>
                          <p className="text-sm font-medium text-text-primary">
                            {registers.find((register) => register.id === session.cashRegisterId)
                              ?.name || 'Caja'}
                          </p>
                          <p className="mt-1 text-xs text-text-secondary">
                            {new Date(session.openedAt).toLocaleString()} —{' '}
                            {session.closedAt ? new Date(session.closedAt).toLocaleString() : ''}
                          </p>
                          {session.closingNote && (
                            <p className="mt-1 text-xs text-warning">{session.closingNote}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums text-text-primary">
                            {formatMoney(session.closingBalance ?? 0, baseCurrency)}
                          </p>
                          {session.closingDifference != null && (
                            <p
                              className={`mt-1 text-xs ${session.closingDifference === 0 ? 'text-success' : 'text-warning'}`}
                            >
                              Diferencia {session.closingDifference >= 0 ? '+' : ''}
                              {formatMoney(session.closingDifference, baseCurrency)}
                            </p>
                          )}
                          <div className="mt-2 flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setReportsSession({
                                  id: session.id,
                                  label: `${registers.find((register) => register.id === session.cashRegisterId)?.name || 'Caja'} · ${new Date(session.openedAt).toLocaleDateString()}`,
                                })
                              }
                              className="text-xs font-medium text-text-secondary hover:text-accent hover:underline"
                            >
                              Reportes
                            </button>
                            <button
                              type="button"
                              onClick={() => void openZReport(session.id)}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              Imprimir
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  {posSessions.filter(
                    (session) =>
                      session.status === 'closed' &&
                      (!registerId || session.cashRegisterId === registerId),
                  ).length === 0 && (
                    <p className="py-8 text-center text-sm text-text-secondary">
                      No hay cierres registrados.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
        <Drawer
          open={showMovementModal}
          onClose={() => setShowMovementModal(false)}
          title="Registrar movimiento de caja"
          icon={<Banknote size={18} aria-hidden="true" />}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void movementForm.handleSubmit();
            }}
            className="grid gap-4"
          >
            <FormSelect
              form={movementForm}
              name="type"
              label="Tipo"
              options={[
                { value: 'in', label: 'Entrada / fondo adicional' },
                { value: 'out', label: 'Salida / caja chica / traslado' },
              ]}
            />
            <FormInput
              form={movementForm}
              name="amount"
              label="Monto"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <FormSelect
                form={movementForm}
                name="currency"
                label="Moneda"
                options={currencyOptions}
              />
              <label className="grid gap-1 text-xs font-medium text-text-secondary">
                Tasa de cambio
                <input
                  type="number"
                  min="0.0000001"
                  step="any"
                  value={movementExchangeRate}
                  readOnly
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                />
              </label>
            </div>
            <FormInput
              form={movementForm}
              name="description"
              label="Concepto y justificante"
              placeholder="Ej. compra de limpieza - factura 001"
              multiline
              rows={3}
              required
            />
            {movementType === 'out' && (
              <>
                <FormSelect
                  form={movementForm}
                  name="category"
                  label="Categoría del gasto"
                  options={[
                    { value: 'Caja chica', label: 'Caja chica' },
                    { value: 'Operación', label: 'Operación' },
                    { value: 'Transporte', label: 'Transporte' },
                    { value: 'Mantenimiento', label: 'Mantenimiento' },
                    { value: 'Servicios', label: 'Servicios' },
                    { value: 'Otros', label: 'Otros' },
                  ]}
                />
                <label className="grid gap-1 text-xs font-medium text-text-secondary">
                  Comprobante o recibo
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(event) => setMovementReceipt(event.target.files?.[0] || null)}
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
                  />
                </label>
              </>
            )}
            {movementError && (
              <p role="alert" className="text-xs text-error">
                {movementError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMovementModal(false)}
                className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  movementMutation.isPending || !movementAmount || !movementDescription.trim()
                }
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
              >
                Registrar movimiento
              </button>
            </div>
          </form>
        </Drawer>
      </div>
      <AuditStartDrawer
        open={showAuditDrawer}
        onClose={() => setShowAuditDrawer(false)}
        registerId={registerId}
        onRegisterChange={setRegisterId}
        onStart={handleStartAudit}
      />
      <CashSessionReportsModal
        open={!!reportsSession}
        onClose={() => setReportsSession(null)}
        sessionId={reportsSession?.id ?? null}
        title={reportsSession ? `Reportes · ${reportsSession.label}` : 'Reportes de la sesión'}
      />
    </div>
  );
}
