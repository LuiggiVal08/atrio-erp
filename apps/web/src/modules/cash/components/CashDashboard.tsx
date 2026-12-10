import { useTranslation } from '@/shared/hooks/useTranslation';
import { formatMoney } from '@/shared/lib/format';
import { useCashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { CashTurnSummary, type MovementGroup } from '@/modules/cash/components/CashTurnSummary';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';

interface CashDashboardProps {
  registerName?: string;
  registerBalance?: number;
  registerId?: string;
  showMovements?: boolean;
  movementGroup?: MovementGroup;
  onMovementGroupChange?: (group: MovementGroup) => void;
}

export function CashDashboard({
  registerName,
  registerBalance,
  registerId,
  showMovements = true,
  movementGroup = 'cash',
  onMovementGroupChange,
}: CashDashboardProps) {
  const { t } = useTranslation();
  const baseCurrency = useBaseCurrency();
  const { data: detail, isLoading } = useCashRegisterDetail(registerId || null);

  return (
    <div className="space-y-4">
      <div className="flex flex-row justify-between gap-3 w-full rounded-lg border border-border bg-surface p-3">
        <div className="flex flex-row gap-1 justify-start content-center items-end">
          <p className="text-xs text-text-secondary">Caja</p>
          <p className="mt-1 text-sm font-semibold text-text-primary">
            {detail?.register.name || registerName || t('cash.register.name')}
          </p>
        </div>
        <div className="flex flex-row gap-1 justify-start content-center items-end">
          <p className="text-xs text-text-secondary">Ubicación</p>
          <p className="mt-1 text-sm font-semibold text-text-primary">
            {detail?.register.location || 'Sin ubicación'}
          </p>
        </div>
        <div className="flex flex-row gap-1 justify-start content-center items-end">
          <p className="text-xs text-text-secondary">Responsable</p>
          <p className="mt-1 text-sm font-semibold text-text-primary">
            {detail?.session?.user?.name || detail?.session?.user?.email || 'Caja cerrada'}
          </p>
        </div>
        <div className="flex flex-row gap-1 justify-start content-center items-end">
          <p className="text-xs text-text-secondary">Estado</p>
          <p
            className={`mt-1 text-sm font-semibold ${detail?.session ? 'text-success' : 'text-text-secondary'}`}
          >
            {detail?.session ? 'Turno abierto' : 'Sin turno abierto'}
          </p>
        </div>
      </div>

      {detail ? (
        <CashTurnSummary
          detail={detail}
          isLoading={isLoading}
          movementGroup={movementGroup}
          onMovementGroupChange={onMovementGroupChange}
        />
      ) : (
        <div className="rounded-lg border border-border bg-surface p-3">
          <p className="text-xs text-text-secondary" title={t('cash.audit.accumulatedBalanceHint')}>
            {t('cash.audit.accumulatedBalance')} ⓘ
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
            {formatMoney(registerBalance ?? 0, baseCurrency)}
          </p>
        </div>
      )}

      {showMovements && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t('cash.audit.summary')}
          </h4>
          <div className="max-h-48 overflow-auto space-y-1">
            {!registerId && (
              <p className="py-4 text-center text-sm text-text-secondary">Seleccione una caja.</p>
            )}
            {registerId && isLoading && (
              <p className="py-4 text-center text-sm text-text-secondary">{t('common.loading')}</p>
            )}
            {registerId && !isLoading && detail?.movements.length === 0 && (
              <p className="py-4 text-center text-sm text-text-secondary">{t('cash.empty')}</p>
            )}
            {detail?.movements.map((movement) => (
              <div
                key={movement.id}
                className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2"
              >
                <div>
                  <p className="text-xs text-text-primary">{movement.description}</p>
                  <p className="text-[10px] text-text-secondary">
                    {new Date(movement.createdAt).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${movement.type === 'out' ? 'text-error' : 'text-success'}`}
                >
                  {movement.type === 'out' ? '-' : '+'}
                  {formatMoney(movement.amount, movement.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
