import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/core/auth/store';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { normalizeCurrency } from '@/shared/lib/currency';
import { useDefaultWarehouse } from '@/modules/inventory/hooks/useWarehouses';
import { offlineQueue } from '@/modules/sales/services/offline-queue';
import { audioService } from '@/platform/interaction';
import { usePosCheckout, type PaymentAllocationInput } from './usePosCheckout';
import { usePosStore, usePosTotals } from '../store/pos-store';

export function useConfirmPayment() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { t } = useTranslation();
  const { data: defaultWarehouse } = useDefaultWarehouse();
  const baseCurrency = useBaseCurrency();
  const pricing = usePricingCurrency().data;
  const documentCurrency = normalizeCurrency(pricing?.baseCurrency, baseCurrency);
  const { baseTotal } = usePosTotals();
  const checkoutMutation = usePosCheckout();
  const setPaymentStatus = usePosStore((s) => s.setPaymentStatus);
  const setLastSale = usePosStore((s) => s.setLastSale);

  const confirm = useCallback(
    async (
      allocations: PaymentAllocationInput[],
      _change: number,
      changeCurrency: string,
      baseAmounts: { total: number; surcharge: number; change: number },
    ) => {
      const state = usePosStore.getState();
      const surcharge = state.paymentContext.surcharge ?? 0;
      const offlineTotal = baseTotal + surcharge;
      const documentToBaseRate = 1;
      if (state.payment.status === 'PROCESSING') return;
      if (allocations.length === 0 || !state.session) return;
      const needsWarehouse = state.cart.some((line) => line.inventoryBehavior !== 'SERVICE');
      if (needsWarehouse && !defaultWarehouse?.id) {
        setPaymentStatus('ERROR', t('inventory.warehouseView.noWarehouse'));
        return;
      }

      setPaymentStatus('PROCESSING');

      const amountReceived = allocations.reduce(
        (sum, allocation) => sum + allocation.amount * (allocation.exchangeRate ?? 1),
        0,
      );

      try {
        const result = await checkoutMutation.mutateAsync({
          cashRegisterId: state.session.cashRegisterId,
          customerId: state.customer?.id ?? null,
          currency: documentCurrency,
          changeCurrency: changeCurrency ?? documentCurrency,
          allocations,
          items: state.cart.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            unitPrice: line.price,
            warehouseId: line.inventoryBehavior === 'SERVICE' ? undefined : defaultWarehouse?.id,
          })),
        });

        setPaymentStatus('SUCCESS');
        audioService.playPayment();
        setLastSale({
          total: result.total,
          surchargeTotal: result.surchargeTotal,
          change: result.change,
          changeCurrency: result.changeCurrency,
          currency: documentCurrency,
          baseCurrency,
          documentToBaseRate,
          baseTotal: baseAmounts.total,
          baseSurchargeTotal: baseAmounts.surcharge,
          baseChange: baseAmounts.change,
          offline: false,
          documentId: result.documentId,
          orderId: result.id,
          date: new Date().toISOString(),
        });
        navigate('/pos/receipt');
      } catch (err: any) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        const noResponse = !err?.response;
        if (!offline && !noResponse) {
          setPaymentStatus('ERROR', err?.message ?? 'Error al procesar el pago');
          audioService.playError();
          return;
        }

        try {
          await offlineQueue.save({
            id: crypto.randomUUID(),
            tenantId: user?.tenantId ?? 'offline',
            branchId: '',
            items: state.cart.map((line) => ({
              id: line.id,
              productId: line.productId,
              productName: line.name,
              sku: line.sku,
              quantity: line.quantity,
              unitPrice: line.price,
              subtotal: line.subtotal,
            })),
            total: offlineTotal,
            paymentMethod: allocations[0]?.method ?? 'cash',
            createdAt: new Date().toISOString(),
            syncedAt: null,
            retryCount: 0,
          });
          setPaymentStatus('SUCCESS');
          audioService.playPayment();
          setLastSale({
            total: offlineTotal,
            surchargeTotal: surcharge,
            change: Math.max(0, amountReceived + surcharge - offlineTotal),
            changeCurrency,
            currency: documentCurrency,
            baseCurrency,
            documentToBaseRate,
            baseTotal: baseAmounts.total,
            baseSurchargeTotal: baseAmounts.surcharge,
            baseChange: baseAmounts.change,
            offline: true,
            date: new Date().toISOString(),
          });
          navigate('/pos/receipt');
        } catch (queueError: any) {
          setPaymentStatus('ERROR', queueError?.message ?? 'No se pudo guardar la venta sin conexión');
          audioService.playError();
        }
      }
    },
    [checkoutMutation, baseTotal, baseCurrency, documentCurrency, user?.tenantId, defaultWarehouse?.id, navigate, setPaymentStatus, setLastSale, t],
  );

  return { confirm, isProcessing: checkoutMutation.isPending };
}
