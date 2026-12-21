import { Image as ImageIcon } from 'lucide-react';
import { forwardRef, useEffect, useRef } from 'react';

import { toastService } from '@/core/services/toast-service';
import { usePricingCurrency } from '@/modules/localization/hooks/useCurrencyConfig';
import { useBaseCurrency } from '@/shared/hooks/useBaseCurrency';
import { useTranslation } from '@/shared/hooks/useTranslation';

import { focusManager, FocusTargets } from '../focus/focus-manager';
import { useProductSearch } from '../hooks/usePosSearch';
import type { ProductHit } from '../hooks/usePosSearch';
import {
  usePosBranchWarehouse,
  usePosWarehouseStockBalances,
  useReserveStock,
} from '../hooks/usePosWarehouseStock';
import { useFirstProductImageUrl } from '../hooks/useProductImageUrl';
import { formatMoney } from '../lib/format';
import { usePosStore } from '../store/pos-store';

interface ProductSearchItemProps {
  product: ProductHit;
  warehouseStock: number;
  cartQuantity: number;
  warehouseName: string | undefined;
  onClick: () => void;
  onMouseEnter: () => void;
  isSelected: boolean;
  currency: string;
  baseCurrency: string;
}

function ProductSearchItem({
  product,
  warehouseStock,
  cartQuantity,
  warehouseName,
  onClick,
  onMouseEnter,
  isSelected,
  currency,
  baseCurrency,
}: ProductSearchItemProps) {
  const { data: imageUrl } = useFirstProductImageUrl(product.id, !!product.imageStorageKey);
  const displayImageUrl = product.imageUrl ?? imageUrl ?? null;

  const availableStock = warehouseStock - cartQuantity;
  const stockClassName =
    availableStock <= 0
      ? 'text-destructive'
      : availableStock <= 5
        ? 'text-warning'
        : 'text-text-muted';
  const isInCart = cartQuantity > 0;

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        onMouseEnter={onMouseEnter}
        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-accent-alpha ${
          isSelected ? 'bg-accent-alpha' : ''
        } ${isInCart ? 'bg-accent-alpha/20' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-10 w-10 rounded-lg bg-surface-hover flex-shrink-0 overflow-hidden flex items-center justify-center">
            {displayImageUrl ? (
              <img
                src={displayImageUrl}
                alt={product.name}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <ImageIcon className="h-6 w-6 text-text-secondary" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-text-primary">{product.name}</p>
            <div className="flex items-center gap-2 text-xs text-text-muted">
              <span>{product.sku}</span>
              <span className="flex items-center gap-1">
                <span aria-hidden="true">📦</span>
                <span className={stockClassName}>
                  {warehouseName ? `Stock ${warehouseName}: ` : 'Stock: '}
                  {availableStock}
                  {isInCart && (
                    <span className="text-accent ml-1">(+{cartQuantity} en carrito)</span>
                  )}
                </span>
              </span>
            </div>
          </div>
        </div>
        <span className="shrink-0 text-right">
          <span className="block font-semibold tabular-nums text-accent">
            {formatMoney(product.price, product.currency ?? currency)}
          </span>
          {product.basePrice !== undefined && (
            <span className="block text-[10px] text-text-muted">
              ≈ {formatMoney(product.basePrice, baseCurrency)}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

export const ProductSearchPanel = forwardRef<HTMLInputElement>(
  function ProductSearchPanel(_props, ref) {
    const baseCurrency = useBaseCurrency();
    const pricing = usePricingCurrency().data;
    const currency = pricing?.currency ?? baseCurrency;
    const { t } = useTranslation();
    const searchQuery = usePosStore((s) => s.ui.searchQuery);
    const setSearchQuery = usePosStore((s) => s.setSearchQuery);
    const addProduct = usePosStore((s) => s.addProduct);
    const setFocusedZone = usePosStore((s) => s.setFocusedZone);
    const cart = usePosStore((s) => s.cart);
    const session = usePosStore((s) => s.session);

    const branchWarehouse = usePosBranchWarehouse();
    const { data: results = [], isLoading } = useProductSearch(searchQuery, branchWarehouse?.id);
    const { data: warehouseBalances = [] } = usePosWarehouseStockBalances(branchWarehouse?.id);
    const reserveStock = useReserveStock();

    const selectedRef = useRef<number>(-1);
    const listRef = useRef<HTMLUListElement>(null);
    const addedRef = useRef(false);

    useEffect(() => {
      selectedRef.current = -1;
    }, [results]);

    const getWarehouseStock = (productId: string) => {
      const balance = warehouseBalances.find((b) => b.productId === productId);
      return balance?.quantity ?? 0;
    };

    const getCartQuantity = (productId: string) => {
      const line = cart.find((l) => l.productId === productId);
      return line?.quantity ?? 0;
    };

    const selectProduct = async (product: ProductHit) => {
      if (addedRef.current) return;
      const strict =
        product.inventoryBehavior !== 'ELABORATED' && product.inventoryBehavior !== 'SERVICE';
      const warehouseStock = getWarehouseStock(product.id);
      const cartQuantity = getCartQuantity(product.id);
      const availableStock = warehouseStock - cartQuantity;
      const warehouseName = branchWarehouse?.name;
      const posSessionId = session?.id ?? null;

      if (strict && availableStock <= 0) {
        if (warehouseStock <= 0) {
          if (warehouseName) {
            toastService.error(
              t('sales.pos.noStockInWarehouse')
                .replace('{name}', product.name)
                .replace('{warehouse}', warehouseName),
            );
          } else {
            toastService.error(t('sales.pos.noStock').replace('{name}', product.name));
          }
        } else {
          if (warehouseName) {
            toastService.error(
              t('sales.pos.noMoreStockInWarehouse')
                .replace('{name}', product.name)
                .replace('{warehouse}', warehouseName),
            );
          } else {
            toastService.error(
              t('sales.pos.lowStock')
                .replace('{name}', product.name)
                .replace('{stock}', String(warehouseStock)),
            );
          }
        }
        return;
      }
      if (strict && !product.blockOnNoStock && warehouseStock <= 0) {
        if (warehouseName) {
          toastService.error(
            t('sales.pos.insufficientStockInWarehouse')
              .replace('{name}', product.name)
              .replace('{warehouse}', warehouseName)
              .replace('{stock}', '0'),
          );
        } else {
          toastService.error(
            t('sales.pos.lowStock').replace('{name}', product.name).replace('{stock}', '0'),
          );
        }
      }

      // Reserve stock on the server
      try {
        const reservation = await reserveStock.mutateAsync({
          productId: product.id,
          warehouseId: branchWarehouse!.id,
          posSessionId,
          quantity: 1,
          ttlMinutes: 15,
        });
        addedRef.current = true;
        addProduct({ ...product, warehouseStock, reservationId: reservation.id });
        setSearchQuery('');
      } catch (error: unknown) {
        let message = 'No se pudo reservar el stock';
        if (error && typeof error === 'object' && 'response' in error) {
          const axiosError = error as { response?: { data?: { message?: string } } };
          message = axiosError.response?.data?.message ?? message;
        } else if (error instanceof Error) {
          message = error.message;
        }
        toastService.error('Stock no disponible', message);
      }
    };

    const selectProductRef = useRef(selectProduct);
    selectProductRef.current = selectProduct;

    useEffect(() => {
      if (addedRef.current) {
        if (searchQuery !== '') {
          setSearchQuery('');
          return;
        }
        focusManager.requestFocus(FocusTargets.SEARCH);
        setFocusedZone('search');
        return;
      }
      if (results.length === 1 && searchQuery.length >= 2) {
        const p = results[0];
        const isExact = p.barcode === searchQuery || p.sku === searchQuery;
        if (isExact) {
          selectProductRef.current(p);
        }
      }
    }, [results, searchQuery, setFocusedZone, setSearchQuery]);

    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const next = Math.min(selectedRef.current + 1, results.length - 1);
        selectedRef.current = next;
        scrollToItem(next);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prev = Math.max(selectedRef.current - 1, 0);
        selectedRef.current = prev;
        scrollToItem(prev);
        return;
      }
      if (e.key === 'Enter' && results.length > 0) {
        e.preventDefault();
        const idx = selectedRef.current >= 0 ? selectedRef.current : 0;
        const product = results[idx];
        if (product) {
          selectProduct(product);
        }
        return;
      }
    };

    const scrollToItem = (index: number) => {
      const el = listRef.current?.children[index] as HTMLElement;
      el?.scrollIntoView({ block: 'nearest' });
    };

    return (
      <search aria-label="Buscar producto" className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              Producto
            </span>
            <kbd className="rounded border border-border bg-surface-hover px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
              F2
            </kbd>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-border-light bg-surface-hover px-3 focus-within:border-accent focus-within:bg-surface">
            <span aria-hidden className="text-text-muted">
              🔍
            </span>
            <input
              ref={ref}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                addedRef.current = false;
                setSearchQuery(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Buscar producto (F2)..."
              className="flex-1 bg-transparent py-2.5 text-base text-text-primary outline-none placeholder:text-text-muted"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  addedRef.current = false;
                  setSearchQuery('');
                }}
                className="text-text-muted hover:text-text-secondary"
                aria-label="Limpiar búsqueda"
              >
                ✕
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Escanea un código o escribe nombre / SKU y presiona Enter.
          </p>
        </div>

        {searchQuery && isLoading && (
          <div className="flex items-center gap-2 px-4 py-3 text-sm text-text-muted">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
            Buscando...
          </div>
        )}

        {searchQuery && !isLoading && results.length > 0 && (
          <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-1">
            {results.map((p, idx) => (
              <ProductSearchItem
                key={p.id}
                product={p}
                warehouseStock={getWarehouseStock(p.id)}
                cartQuantity={getCartQuantity(p.id)}
                warehouseName={branchWarehouse?.name}
                onClick={() => selectProduct(p)}
                onMouseEnter={() => {
                  selectedRef.current = idx;
                }}
                isSelected={idx === selectedRef.current}
                currency={currency}
                baseCurrency={baseCurrency}
              />
            ))}
          </ul>
        )}

        {searchQuery && !isLoading && results.length === 0 && (
          <div className="px-4 py-3 text-sm text-text-muted">
            Producto no encontrado. Verifica el código o nombre.
          </div>
        )}

        {!searchQuery && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <span aria-hidden className="text-3xl">
              ⌨️
            </span>
            <p className="text-sm text-text-muted">
              El cursor vive aquí. Busca y agrega productos sin tocar el mouse.
            </p>
          </div>
        )}
      </search>
    );
  },
);
