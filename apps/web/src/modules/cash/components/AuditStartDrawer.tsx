import { useAuthStore } from '@/core/auth/store';
import { Drawer } from '@/core/components/Drawer';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { useCashRegisterDetail } from '@/modules/cash/hooks/useCashRegisterDetail';
import { CashTurnSummary } from '@/modules/cash/components/CashTurnSummary';
import { usePosSessions } from '@/modules/sales/hooks/usePosSessions';
import { useTranslation } from '@/shared/hooks/useTranslation';

interface AuditStartDrawerProps {
  open: boolean;
  onClose: () => void;
  registerId: string;
  onRegisterChange: (registerId: string) => void;
  onStart: () => void;
}

export function AuditStartDrawer({
  open,
  onClose,
  registerId,
  onRegisterChange,
  onStart,
}: AuditStartDrawerProps) {
  const { t } = useTranslation();
  const currentUser = useAuthStore((state) => state.user);
  const { data: registers = [] } = useCashRegisters();
  const { data: posSessions = [], isLoading: isLoadingSessions } = usePosSessions();
  const { data: detail, isLoading: isLoadingDetail } = useCashRegisterDetail(registerId || null);
  const openSessions = posSessions.filter((session) => session.status === 'open');
  const selectedSession = openSessions.find((session) => session.cashRegisterId === registerId);
  const canStart = !!selectedSession && !!detail;

  return (
    <Drawer open={open} onClose={onClose} title={t('cash.audit.drawerTitle')}>
      <div className="space-y-5">
        <div className="grid gap-1">
          <label className="text-xs font-medium text-text-secondary" htmlFor="audit-session-select">
            {t('cash.audit.selectOpenSession')}
          </label>
          <select
            id="audit-session-select"
            value={registerId}
            onChange={(event) => onRegisterChange(event.target.value)}
            className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
          >
            <option value="">{t('cash.audit.selectOpenSession')}</option>
            {openSessions.map((session) => (
              <option key={session.id} value={session.cashRegisterId}>
                {registers.find((register) => register.id === session.cashRegisterId)?.name ??
                  t('cash.register.name')}
                {' · '}
                {session.userId === currentUser?.id
                  ? t('cash.audit.myTurn')
                  : t('cash.audit.otherCashier')}
              </option>
            ))}
          </select>
          {!isLoadingSessions && openSessions.length === 0 && (
            <p className="mt-1 text-xs text-warning">{t('cash.audit.noOpenSession')}</p>
          )}
        </div>

        <CashTurnSummary detail={detail} isLoading={isLoadingDetail && !!registerId} />

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm text-text-secondary"
          >
            {t('cash.audit.reject')}
          </button>
          <button
            type="button"
            onClick={onStart}
            disabled={!canStart || isLoadingSessions}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
          >
            {t('cash.audit.start')}
          </button>
        </div>
      </div>
    </Drawer>
  );
}
