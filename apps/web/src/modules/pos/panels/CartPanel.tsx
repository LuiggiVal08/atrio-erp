import { toastService } from '@/core/services/toast-service';
import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';
import { logger } from '@/shared/lib/logger';

import {
  usePosBranchWarehouse,
  usePosWarehouseStockBalances,
  useReleaseReservation,
  useReserveStock,
} from '../hooks/usePosWarehouseStock';
import { formatMoney } from '../lib/format';
import { usePosStore } from '../store/pos-store';

const ROW_GRID = 'grid grid-cols-[6.5rem_minmax(0,1fr)_5.5rem_6rem_1.5rem] items-center gap-3';

export function CartPanel() {
  const baseCurrency = useBaseCurrency();
  const pricing = usePricingCurrency().data;
  const currency = pricing?.currency ?? baseCurrency;
  const { t } = useTranslation();
  const cart = usePosStore((s) => s.cart);
  const selectedLineIndex = usePosStore((s) => s.ui.selectedLineIndex);
  const updateQuantity = usePosStore((s) => s.updateQuantity);
  const removeLine = usePosStore((s) => s.removeLine);
  const setSelectedLineIndex = usePosStore((s) => s.setSelectedLineIndex);
  const setReservationId = usePosStore((s) => s.setReservationId);
  const releaseReservation = usePosStore((s) => s.releaseReservation);
  const session = usePosStore((s) => s.session);

  const branchWarehouse = usePosBranchWarehouse();
  const { data: warehouseBalances = [] } = usePosWarehouseStockBalances(branchWarehouse?.id);
  const releaseReservationApi = useReleaseReservation();
  const reserveStockApi = useReserveStock();

  const getWarehouseStock = (productId: string) => {
    const balance = warehouseBalances.find((b) => b.productId === productId);
    return balance?.quantity ?? 0;
  };

  const warehouseName = branchWarehouse?.name;
  const posSessionId = session?.id ?? null;

  const handleIncreaseQuantity = async (line: (typeof cart)[0]) => {
    const warehouseStock = getWarehouseStock(line.productId);
    const newQuantity = line.quantity + 1;
    if (newQuantity > warehouseStock) {
      if (warehouseStock === 0) {
        if (warehouseName) {
          toastService.error(
            t('sales.pos.noStockInWarehouse')
              .replace('{name}', line.name)
              .replace('{warehouse}', warehouseName),
          );
        } else {
          toastService.error(t('sales.pos.noStock').replace('{name}', line.name));
        }
      } else if (warehouseStock === 1) {
        if (warehouseName) {
          toastService.error(
            t('sales.pos.noMoreStockInWarehouse')
              .replace('{name}', line.name)
              .replace('{warehouse}', warehouseName),
          );
        } else {
          toastService.error(
            t('sales.pos.lowStock').replace('{name}', line.name).replace('{stock}', '1'),
          );
        }
      } else {
        if (warehouseName) {
          toastService.error(
            t('sales.pos.insufficientStockInWarehouse')
              .replace('{name}', line.name)
              .replace('{warehouse}', warehouseName)
              .replace('{stock}', String(warehouseStock)),
          );
        } else {
          toastService.error(
            t('sales.pos.lowStock')
              .replace('{name}', line.name)
              .replace('{stock}', String(warehouseStock)),
          );
        }
      }
      return;
    }

    // Reserve additional unit on the server
    try {
      const reservation = await reserveStockApi.mutateAsync({
        productId: line.productId,
        warehouseId: branchWarehouse!.id,
        posSessionId,
        quantity: 1,
        ttlMinutes: 15,
      });
      setReservationId(line.id, reservation.id);
      updateQuantity(line.id, newQuantity, getWarehouseStock(line.productId));
    } catch (error: unknown) {
      let message = 'No se pudo reservar stock adicional';
      if (error && typeof error === 'object' && 'response' in error) {
        const axiosError = error as { response?: { data?: { message?: string } } };
        message = axiosError.response?.data?.message ?? message;
      } else if (error instanceof Error) {
        message = error.message;
      }
      toastService.error('Stock no disponible', message);
    }
  };

  const handleRemoveLine = async (lineId: string) => {
    const line = cart.find((l) => l.id === lineId);
    if (line?.reservationId && branchWarehouse) {
      try {
        await releaseReservationApi.mutateAsync({
          productId: line.productId,
          warehouseId: branchWarehouse.id,
          reservationId: line.reservationId,
        });
      } catch (error: unknown) {
        logger.error('Failed to release reservation:', error);
      }
    }
    releaseReservation(lineId);
    removeLine(lineId);
  };

  if (cart.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <span aria-hidden className="text-4xl">
          🛒
        </span>
        <p className="text-sm font-medium text-text-secondary">El carrito está vacío</p>
        <p className="max-w-xs text-xs text-text-muted">
          Busca un producto con F2 o escanea un código para iniciar la venta.
        </p>
      </div>
    );
  }

  return (
    <ul aria-label="Carrito de compras" className="flex flex-col">
      <div
        className={`${ROW_GRID} sticky top-0 z-10 border-b border-border bg-surface-hover px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-text-secondary`}
      >
        <span>Cant.</span>
        <span>Producto</span>
        <span className="text-right">P. unit.</span>
        <span className="text-right">Subtotal</span>
        <span />
      </div>

      {cart.map((line, idx) => (
        <li
          key={line.id}
          className={`${ROW_GRID} border-b border-border px-4 py-2.5 transition-colors ${
            idx === selectedLineIndex
              ? 'bg-accent-alpha shadow-[inset_3px_0_0_0_var(--accent-main)]'
              : 'hover:bg-surface-hover'
          }`}
        >
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedLineIndex(idx)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedLineIndex(idx);
              }
            }}
            className="contents cursor-pointer"
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (line.quantity > 1) {
                    // Release one unit from reservation
                    if (line.reservationId && branchWarehouse) {
                      try {
                        await releaseReservationApi.mutateAsync({
                          productId: line.productId,
                          warehouseId: branchWarehouse.id,
                          reservationId: line.reservationId,
                        });
                        // Create new reservation for the reduced quantity
                        const reservation = await reserveStockApi.mutateAsync({
                          productId: line.productId,
                          warehouseId: branchWarehouse.id,
                          posSessionId,
                          quantity: line.quantity - 1,
                          ttlMinutes: 15,
                        });
                        setReservationId(line.id, reservation.id);
                      } catch (error: unknown) {
                        logger.error('Failed to adjust reservation:', error);
                      }
                    }
                    updateQuantity(line.id, line.quantity - 1, getWarehouseStock(line.productId));
                  }
                }}
                className="flex h-7 w-7 items-center justify-center rounded text-sm font-medium text-text-secondary hover:bg-surface-hover"
                aria-label="Disminuir cantidad"
              >
                −
              </button>
              <span className="w-8 text-center text-sm font-medium tabular-nums text-text-primary">
                {line.quantity}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleIncreaseQuantity(line);
                }}
                className="flex h-7 w-7 items-center justify-center rounded text-sm font-medium text-text-secondary hover:bg-surface-hover"
                aria-label="Aumentar cantidad"
              >
                +
              </button>
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text-primary">{line.name}</p>
              <p className="text-xs text-text-muted">{line.sku}</p>
              {warehouseName && (
                <p className="text-xs text-text-muted flex items-center gap-1">
                  <span aria-hidden="true">📦</span>
                  <span>
                    Stock {warehouseName}: {getWarehouseStock(line.productId)}
                  </span>
                </p>
              )}
            </div>

            <div className="text-right text-sm tabular-nums text-text-secondary">
              <span className="block">{formatMoney(line.price, line.currency ?? currency)}</span>
              {line.basePrice !== undefined && (
                <span className="block text-[10px] text-text-muted">
                  ≈ {formatMoney(line.basePrice, baseCurrency)}
                </span>
              )}
            </div>
            <div className="text-right text-sm font-semibold tabular-nums text-text-primary">
              {formatMoney(line.subtotal, line.currency ?? currency)}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleRemoveLine(line.id);
              }}
              className="flex h-7 w-7 items-center justify-center rounded text-text-muted hover:bg-error/10 hover:text-error"
              aria-label="Eliminar"
            >
              ✕
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
