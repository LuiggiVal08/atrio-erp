import { useCallback, useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { useAuthStore } from '@/core/auth/store';
import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';
import { usePosSessions } from '@/modules/sales/hooks/usePosSessions';
import { scannerEngine, audioService, ScannerProvider } from '@/platform/interaction';
import { useReferenceCurrency } from '@/shared/hooks/useReferenceCurrency';
import { logger } from '@/shared/lib/logger';

import { FocusTargets, focusManager } from '../focus/focus-manager';
import { useFocus } from '../focus/useFocus';
import { useReleaseReservationsBySession } from '../hooks/usePosWarehouseStock';
import { formatMoney } from '../lib/format';
import { CartPanel } from '../panels/CartPanel';
import { CustomerPanel } from '../panels/CustomerPanel';
import { KeyboardHelpOverlay } from '../panels/KeyboardHelpOverlay';
import { ProductSearchPanel } from '../panels/ProductSearchPanel';
import { TotalsPanel } from '../panels/TotalsPanel';
import { usePosStore, usePosTotals } from '../store/pos-store';
import { PosHeader } from './PosHeader';
import { PosKeyboardProvider } from './PosKeyboardProvider';
import { PosLayout } from './PosLayout';

export function PosShell() {
  const navigate = useNavigate();
  const session = usePosStore((s) => s.session);
  const cart = usePosStore((s) => s.cart);
  const paymentStatus = usePosStore((s) => s.payment.status);
  const helpOpen = usePosStore((s) => s.ui.helpOpen);
  const customerSearchOpen = usePosStore((s) => s.ui.customerSearchOpen);
  const setHelpOpen = usePosStore((s) => s.setHelpOpen);
  const resetSale = usePosStore((s) => s.resetSale);
  const openSession = usePosStore((s) => s.openSession);
  const closeSession = usePosStore((s) => s.closeSession);
  const { mutateAsync: releaseReservationsBySession } = useReleaseReservationsBySession();

  const { user } = useAuthStore();
  const { data: sessions, isLoading: sessionsLoading } = usePosSessions(!!user);
  const { data: registers, isLoading: registersLoading } = useCashRegisters();

  const activeRegisters = (registers ?? []).filter((register) => register.isActive);
  const openSessions = (sessions ?? []).filter(
    (candidate) =>
      candidate.status === 'open' &&
      activeRegisters.some((register) => register.id === candidate.cashRegisterId),
  );
  const serverSession =
    openSessions.find((candidate) => candidate.userId === user?.id) ?? openSessions[0];
  const openRegister = activeRegisters.find(
    (register) => register.id === serverSession?.cashRegisterId,
  );

  useEffect(() => {
    if (serverSession && openRegister) {
      openSession({
        id: serverSession.id,
        cashRegisterId: openRegister.id,
        cashRegisterName: openRegister.name,
        userId: serverSession.userId,
        userName: user?.name ?? '',
        openedAt: serverSession.openedAt,
        status: 'OPEN',
        trainingMode: false,
      });
    } else if (!sessionsLoading && !registersLoading) {
      closeSession();
    }
  }, [
    serverSession,
    openRegister,
    sessionsLoading,
    registersLoading,
    openSession,
    closeSession,
    user?.name,
  ]);

  const { ref: searchRef, requestFocus: focusSearch } = useFocus(FocusTargets.SEARCH);
  const { ref: customerRef, requestFocus: focusCustomer } = useFocus(FocusTargets.CUSTOMER_SEARCH);

  useEffect(() => {
    if (session && session.id === serverSession?.id) {
      focusSearch();
    }
  }, [session, serverSession?.id, focusSearch]);

  const { total } = usePosTotals();

  const handleSearchFocus = useCallback(() => {
    focusSearch();
  }, [focusSearch]);

  const handleCustomerSearch = useCallback(() => {
    usePosStore.getState().setCustomerSearchOpen(true);
    focusCustomer();
  }, [focusCustomer]);

  const handlePay = useCallback(() => {
    const state = usePosStore.getState();
    if (state.cart.length === 0) return;
    if (state.payment.status === 'PROCESSING') return;
    navigate('/pos/payment');
  }, [navigate]);

  const handleNewSale = useCallback(async () => {
    if (session?.id) {
      try {
        await releaseReservationsBySession(session.id);
      } catch (error) {
        logger.error('Failed to release reservations:', error);
      }
    }
    usePosStore.getState().releaseAllReservations();
    resetSale();
    usePosStore.getState().setSearchQuery('');
    focusManager.clearHistory();
    focusSearch();
  }, [resetSale, focusSearch, session, releaseReservationsBySession]);

  const handleHelp = useCallback(() => {
    setHelpOpen(true);
  }, [setHelpOpen]);

  const handleCloseHelp = useCallback(() => {
    setHelpOpen(false);
    focusSearch();
  }, [setHelpOpen, focusSearch]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  useEffect(() => {
    const unsub = scannerEngine.onScan((code) => {
      const state = usePosStore.getState();
      state.setSearchQuery(code);
      state.setFocusedZone('search');
    });
    scannerEngine.start();
    return () => {
      unsub();
      scannerEngine.stop();
    };
  }, []);

  useEffect(() => {
    const unsub = usePosStore.subscribe((state, prev) => {
      if (state.cart.length > prev.cart.length) {
        audioService.playScan();
      }
      if (state.payment.status === 'SUCCESS' && prev.payment.status === 'PROCESSING') {
        audioService.playPayment();
      }
      if (state.payment.status === 'ERROR' && prev.payment.status === 'PROCESSING') {
        audioService.playError();
      }
    });
    return unsub;
  }, []);

  if (sessionsLoading || registersLoading) {
    return <PosStatus message="Buscando caja abierta…" />;
  }

  if (!serverSession) {
    return <Navigate to="/cash/registers" replace />;
  }

  if (!session || session.id !== serverSession.id) {
    return <PosStatus message="Cargando caja…" />;
  }

  const isProcessing = paymentStatus === 'PROCESSING';

  return (
    <ScannerProvider enabled={!helpOpen && !customerSearchOpen}>
      <PosKeyboardProvider
        onSearchFocus={handleSearchFocus}
        onCustomerSearch={handleCustomerSearch}
        onPay={handlePay}
        onNewSale={handleNewSale}
        onPrint={handlePrint}
        onHelp={handleHelp}
        isProcessing={isProcessing}
      >
        <div className="flex h-full flex-col">
          <PosHeader onHelp={handleHelp} />
          <PosLayout
            searchPanel={<ProductSearchPanel ref={searchRef} />}
            cartPanel={<CartPanel />}
            customerPanel={<CustomerPanel ref={customerRef} />}
            totalsPanel={<TotalsPanel />}
            paymentBar={
              <PaymentBar
                onPay={handlePay}
                cartCount={cart.length}
                total={total}
                isProcessing={isProcessing}
              />
            }
          />
        </div>

        {helpOpen && <KeyboardHelpOverlay onClose={handleCloseHelp} />}
      </PosKeyboardProvider>
    </ScannerProvider>
  );
}

export function PaymentBar({
  onPay,
  cartCount,
  total,
  isProcessing,
}: {
  onPay: () => void;
  cartCount: number;
  total: number;
  isProcessing: boolean;
}) {
  const currency = useReferenceCurrency();

  return (
    <section
      aria-label="Barra de cobro"
      className="flex shrink-0 items-center justify-between gap-4 border-t border-border px-4 py-3"
    >
      <span className="text-xs text-text-secondary">
        {cartCount === 0
          ? 'Agrega productos para iniciar la venta'
          : `${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'}`}
      </span>
      <div className="flex items-center gap-4">
        <div className="text-right">
          <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">Total</p>
          <p className="text-xl font-bold tabular-nums text-text-primary">
            {formatMoney(total, currency)}
          </p>
        </div>
        <button
          onClick={onPay}
          disabled={cartCount === 0 || isProcessing}
          aria-keyshortcuts="F8"
          className="flex items-center gap-2 rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-on-accent shadow-sm hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          COBRAR
          <kbd className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">F8</kbd>
        </button>
      </div>
    </section>
  );
}

function PosStatus({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center bg-surface-hover">
      <p className="text-sm text-text-secondary">{message}</p>
    </div>
  );
}
