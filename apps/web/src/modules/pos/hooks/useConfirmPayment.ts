import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '@/core/auth/store';
import { useHeaderStore } from '@/core/store/header-store';
import { useDefaultWarehouse } from '@/modules/inventory/hooks/useWarehouses';
import { offlineQueue } from '@/modules/sales/services/offline-queue';
import { audioService } from '@/platform/interaction';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { calculatePosTotals, usePosStore, usePosTotals, type CartLine } from '../store/pos-store';
import {
  usePosCheckout,
  type ChangeLineInput,
  type CheckoutInput,
  type PaymentAllocationInput,
} from './usePosCheckout';
import { usePosPricingCurrency } from './usePosPricingCurrency';

const roundTicketMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function receiptBaseUnitPrice(line: CartLine): number {
  if (line.basePrice !== undefined) return roundTicketMoney(line.basePrice);
  if (line.catalogRate && line.catalogRate > 0)
    return roundTicketMoney(line.price * line.catalogRate);
  return roundTicketMoney(line.price);
}

export function useConfirmPayment() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const tenantName = useHeaderStore((s) => s.tenantName);
  const branchName = useHeaderStore((s) => s.branchName);
  const { t } = useTranslation();
  const { data: defaultWarehouse } = useDefaultWarehouse();
  const baseCurrency = useBaseCurrency();
  const { documentCurrency } = usePosPricingCurrency();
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
      changeLines?: ChangeLineInput[],
    ) => {
      const state = usePosStore.getState();
      const surcharge = state.paymentContext.surcharge ?? 0;
      const transactionTax = state.paymentContext.transactionTax ?? 0;
      const offlineTotal = baseTotal + surcharge + transactionTax;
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
      const cartTotals = calculatePosTotals(state.cart);
      const transactionTaxTotal = state.paymentContext.transactionTax ?? 0;
      const receiptTotal = roundTicketMoney(
        baseAmounts.total + baseAmounts.surcharge + transactionTaxTotal,
      );
      const receiptDetails = {
        subtotal: cartTotals.subtotal,
        taxTotal: cartTotals.taxTotal,
        baseSubtotal: cartTotals.baseSubtotal,
        baseTaxTotal: cartTotals.baseTaxTotal,
        transactionTaxTotal,
        items: state.cart.map((line) => {
          const baseUnitPrice = receiptBaseUnitPrice(line);
          return {
            name: line.name,
            sku: line.sku,
            quantity: line.quantity,
            unitPrice: line.price,
            subtotal: line.subtotal,
            baseUnitPrice,
            baseSubtotal: roundTicketMoney(line.quantity * baseUnitPrice),
            taxRate: line.taxRate,
          };
        }),
        tenantName: tenantName ?? undefined,
        branchName: branchName ?? undefined,
        cashierName: state.session.userName,
        cashRegisterName: state.session.cashRegisterName,
        customerName: state.customer?.name,
        customerTaxId: state.customer?.taxId,
      };

      const operationId = crypto.randomUUID();
      const checkoutInput: CheckoutInput = {
        cashRegisterId: state.session.cashRegisterId,
        customerId: state.customer?.id ?? null,
        currency: documentCurrency,
        changeCurrency: changeCurrency ?? documentCurrency,
        changeLines,
        allocations,
        items: state.cart.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.price,
          warehouseId: line.inventoryBehavior === 'SERVICE' ? undefined : defaultWarehouse?.id,
        })),
        operationId,
      };

      try {
        const result = await checkoutMutation.mutateAsync(checkoutInput);

        setPaymentStatus('SUCCESS');
        audioService.playPayment();
        setLastSale({
          ...receiptDetails,
          total: receiptTotal,
          surchargeTotal: baseAmounts.surcharge,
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
          const responseMessage = err?.response?.data?.message;
          const message = Array.isArray(responseMessage)
            ? responseMessage.join(', ')
            : typeof responseMessage === 'string'
              ? responseMessage
              : err?.message;
          setPaymentStatus('ERROR', message ?? 'Error al procesar el pago');
          audioService.playError();
          return;
        }

        try {
          await offlineQueue.save({
            id: operationId,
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
            checkout: {
              input: checkoutInput,
              baseCurrency,
            },
          });
          setPaymentStatus('SUCCESS');
          audioService.playPayment();
          setLastSale({
            ...receiptDetails,
            total: receiptTotal,
            surchargeTotal: baseAmounts.surcharge,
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
          setPaymentStatus(
            'ERROR',
            queueError?.message ?? 'No se pudo guardar la venta sin conexión',
          );
          audioService.playError();
        }
      }
    },
    [
      checkoutMutation,
      baseTotal,
      baseCurrency,
      documentCurrency,
      tenantName,
      branchName,
      user?.name,
      user?.tenantId,
      defaultWarehouse?.id,
      navigate,
      setPaymentStatus,
      setLastSale,
      t,
    ],
  );

  return { confirm, isProcessing: checkoutMutation.isPending };
}
