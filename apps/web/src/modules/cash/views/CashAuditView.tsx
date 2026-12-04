import { useTranslation } from '@/shared/hooks/useTranslation';
import { useNavigate } from 'react-router-dom';
import api from '@/shared/lib/api/client';
import { getCurrencyOptions, normalizeCurrency } from '@/shared/lib/currency';
import { formatMoney } from '@/shared/lib/format';
import { useCashAuditStore, type ExpectedAmounts } from '@/modules/cash/store/cash-audit-store';
import { AuditFormView } from '@/modules/cash/components/AuditFormView';
import { CashDashboard } from '@/modules/cash/components/CashDashboard';
import { AuditStartDrawer } from '@/modules/cash/components/AuditStartDrawer';
import { CashSessionReportsModal } from '@/modules/cash/components/CashSessionReportsModal';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useCashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { Modal } from '@/core/components/Modal';
import { useAuthStore } from '@/core/auth/store';
import { usePosSessions } from '@/modules/sales/hooks/usePosSessions';
import { useCloseCashSession, useSubmitCashCounts } from '@/modules/cash/hooks/useCashSession';
import { useCreateCashMovement } from '@/modules/cash/hooks/useCashMovements';
import { useCurrencyRates } from '@/modules/localization/hooks/useCurrencyRates';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { FormInput, FormSelect, applyServerErrors, resolveServerErrorMessage } from '@/shared/form';
import {
  cashMovementSchema,
  type CashMovementValues,
} from '@/shared/validation/cash-movement';

export function CashAuditView() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { audit, startAudit, isAuditing } = useCashAuditStore();
  const { data: registers = [] } = useCashRegisters();
  const { data: posSessions = [] } = usePosSessions();
  const currentUser = useAuthStore((state) => state.user);
  const [registerId, setRegisterId] = useState('');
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
  const sessionId = registerDetail?.session?.id ?? '';
  const closeSessionMutation = useCloseCashSession(sessionId);
  const submitCountsMutation = useSubmitCashCounts(sessionId);
  const currencyOptions = useMemo(() => getCurrencyOptions(locale || 'es'), [locale]);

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
      .filter((rate) => normalizeCurrency(rate.fromCurrency) === from && normalizeCurrency(rate.toCurrency) === base)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const inverse = rates
      .filter((rate) => normalizeCurrency(rate.fromCurrency) === base && normalizeCurrency(rate.toCurrency) === from)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (direct?.rate > 0) setMovementExchangeRate(String(direct.rate));
    else if (inverse?.rate > 0) setMovementExchangeRate(String(1 / inverse.rate));
    else setMovementExchangeRate('');
  }, [movementCurrency, baseCurrency, rates]);

  const handleStartAudit = () => {
    if (!registerId || !registerDetail?.session) return;
    const payments = registerDetail?.totals.payments ?? [];
    const card = payments
      .filter((payment) => ['card', 'point'].includes(payment.method))
      .reduce((sum, payment) => sum + (payment.baseAmount ?? payment.amount), 0);
    const transfer = payments
      .filter((payment) => ['transfer', 'mobile_payment'].includes(payment.method))
      .reduce((sum, payment) => sum + (payment.baseAmount ?? payment.amount), 0);
    const expected: ExpectedAmounts = {
      cash: registerDetail?.totals.expectedCash ?? selectedRegister?.balance ?? 0,
      card,
      transfer,
      cashByCurrency: registerDetail?.totals.expectedCashByCurrency ?? Object.fromEntries(
        (registerDetail?.totals.cashByCurrency ?? []).map((cash) => [
          normalizeCurrency(cash.currency),
          cash.amount,
        ]),
      ),
      digitalByCurrency: registerDetail?.totals.digitalByCurrency ?? [],
    };
    startAudit(registerId, expected);
    setShowAuditDrawer(false);
  };

  const handleApproveAudit = async () => {
    if (!sessionId || !audit) return;
    const counts = Object.entries(audit.closingDenominations).flatMap(([currency, denominations]) =>
      Object.entries(denominations).map(([denomination, quantity]) => ({
        currency,
        denomination: Number(denomination),
        quantity,
      })),
    );
    if (counts.length > 0) {
      await submitCountsMutation.mutateAsync({ countType: 'CLOSING', counts });
    }
    await closeSessionMutation.mutateAsync({
      justificationNote: audit.closingNote || undefined,
      countedBalances: audit.countedCashByCurrency,
    });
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-border px-6 py-3">
        <h1 className="text-lg font-bold text-text-primary">{t('cash.audit.title')}</h1>
        <div className="flex items-center gap-2">
          {!isAuditing && (
            <button
              type="button"
              onClick={() => setShowAuditDrawer(true)}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              {t('cash.audit.start')}
            </button>
          )}
          {registerDetail?.session && registerDetail.session.user?.id === currentUser?.id && (
            <button
              type="button"
              onClick={() => setShowMovementModal(true)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text-primary hover:border-accent hover:text-accent"
            >
              Registrar movimiento
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-auto p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <CashDashboard
          registerName={selectedRegister?.name}
          registerBalance={selectedRegister?.balance}
          registerId={registerId || undefined}
          showMovements={false}
        />
        <div className="space-y-4">
          {isAuditing && <AuditFormView onApprove={handleApproveAudit} />}

          <section className="rounded-xl border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 className="text-sm font-semibold text-text-primary">Movimientos del turno</h2>
              <span className="text-xs tabular-nums text-text-secondary">
                {registerDetail?.movements.length ?? 0} movimientos
              </span>
            </div>
            <div className="max-h-72 overflow-auto p-2">
              {!registerId && (
                <p className="py-8 text-center text-sm text-text-secondary">Seleccione una caja.</p>
              )}
              {registerId && !registerDetail && (
                <p className="py-8 text-center text-sm text-text-secondary">Cargando movimientos...</p>
              )}
              {registerDetail?.movements.length === 0 && (
                <p className="py-8 text-center text-sm text-text-secondary">No hay movimientos en el turno abierto.</p>
              )}
              {registerDetail?.movements.map((movement) => (
                <div
                  key={movement.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-border px-3 py-3 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {movement.description || (movement.type === 'in' ? 'Ingreso de caja' : 'Salida de caja')}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
                      <span>{movementMethodLabels[movement.paymentMethod] ?? movement.paymentMethod}</span>
                      <span>{new Date(movement.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-sm font-semibold tabular-nums ${
                      movement.type === 'out' ? 'text-red-400' : 'text-emerald-400'
                    }`}>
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
                {posSessions.filter((session) => session.status === 'closed' && (!registerId || session.cashRegisterId === registerId)).length} cierres
              </span>
            </div>
            <div className="max-h-64 overflow-auto p-2">
              {posSessions
                .filter((session) => session.status === 'closed' && (!registerId || session.cashRegisterId === registerId))
                .map((session) => (
                  <div key={session.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border px-3 py-3 last:border-b-0">
                    <div>
                      <p className="text-sm font-medium text-text-primary">
                        {registers.find((register) => register.id === session.cashRegisterId)?.name || 'Caja'}
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {new Date(session.openedAt).toLocaleString()} — {session.closedAt ? new Date(session.closedAt).toLocaleString() : ''}
                      </p>
                      {session.closingNote && (
                        <p className="mt-1 text-xs text-amber-400">{session.closingNote}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-text-primary">
                        {formatMoney(session.closingBalance ?? 0, baseCurrency)}
                      </p>
                      {session.closingDifference != null && (
                        <p className={`mt-1 text-xs ${session.closingDifference === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          Diferencia {(session.closingDifference >= 0 ? '+' : '')}{formatMoney(session.closingDifference, baseCurrency)}
                        </p>
                      )}
                      <div className="mt-2 flex items-center justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => setReportsSession({
                            id: session.id,
                            label: `${registers.find((register) => register.id === session.cashRegisterId)?.name || 'Caja'} · ${new Date(session.openedAt).toLocaleDateString()}`,
                          })}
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
              {posSessions.filter((session) => session.status === 'closed' && (!registerId || session.cashRegisterId === registerId)).length === 0 && (
                <p className="py-8 text-center text-sm text-text-secondary">No hay cierres registrados.</p>
              )}
            </div>
          </section>
        </div>
      </div>
        <Modal open={showMovementModal} onClose={() => setShowMovementModal(false)} title="Registrar movimiento de caja">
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
                  className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text-primary"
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
                    className="rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text-primary"
                  />
                </label>
              </>
            )}
            {movementError && (
              <p role="alert" className="text-xs text-error">{movementError}</p>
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
                disabled={movementMutation.isPending || !movementAmount || !movementDescription.trim()}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Registrar movimiento
              </button>
            </div>
          </form>
        </Modal>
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
