import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartLine {
  id: string;
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  price: number;
  basePrice?: number;
  currency?: string;
  catalogRate?: number;
  quantity: number;
  subtotal: number;
  inventoryBehavior: 'RESALE' | 'INPUT' | 'ELABORATED' | 'SERVICE';
  blockOnNoStock: boolean;
  stock: number;
  taxRate: number;
  reservationId?: string;
}

export interface PosSession {
  id: string;
  cashRegisterId: string;
  cashRegisterName: string;
  userId: string;
  userName: string;
  openedAt: string;
  status: 'OPEN' | 'CLOSED';
  trainingMode: boolean;
}

export interface Customer {
  id: string;
  name: string;
  taxId: string;
}

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'MOBILE_PAYMENT' | 'POINT' | 'WALLET';

export type PaymentStatus = 'IDLE' | 'VALIDATING_STOCK' | 'PROCESSING' | 'SUCCESS' | 'ERROR';

export interface PaymentState {
  status: PaymentStatus;
  error: string | null;
}

export interface PaymentContext {
  paymentMethodId: string | null;
  currencyRateId: string | null;
  surcharge: number;
  transactionTax: number;
}

export interface LastSaleItem {
  name: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  baseUnitPrice: number;
  baseSubtotal: number;
  taxRate: number;
}

export interface LastSale {
  total: number;
  subtotal: number;
  taxTotal: number;
  baseSubtotal: number;
  baseTaxTotal: number;
  surchargeTotal: number;
  transactionTaxTotal: number;
  change: number;
  changeCurrency: string;
  currency: string;
  baseCurrency: string;
  documentToBaseRate: number;
  baseTotal: number;
  baseSurchargeTotal: number;
  baseChange: number;
  offline: boolean;
  documentId?: string;
  orderId?: string;
  date: string;
  items: LastSaleItem[];
  tenantName?: string;
  branchName?: string;
  cashierName?: string;
  cashRegisterName?: string;
  customerName?: string;
  customerTaxId?: string;
}

export type Zone = 'search' | 'cart' | 'customer' | 'payment';

export interface PosUIState {
  focusedZone: Zone;
  searchQuery: string;
  customerSearchOpen: boolean;
  customerSearchQuery: string;
  selectedLineIndex: number;
  helpOpen: boolean;
}

interface PosStore {
  session: PosSession | null;
  cart: CartLine[];
  customer: Customer | null;
  payment: PaymentState;
  paymentContext: PaymentContext;
  lastSale: LastSale | null;
  ui: PosUIState;

  openSession: (session: PosSession) => void;
  closeSession: () => void;
  setTrainingMode: (on: boolean) => void;

  addProduct: (product: {
    id: string;
    name: string;
    sku: string;
    barcode: string;
    price: number;
    basePrice?: number;
    currency?: string;
    catalogRate?: number;
    inventoryBehavior?: 'RESALE' | 'INPUT' | 'ELABORATED' | 'SERVICE';
    blockOnNoStock?: boolean;
    stock?: number;
    taxRate?: number;
    warehouseStock?: number;
    reservationId?: string;
  }) => void;
  updateQuantity: (lineId: string, qty: number, warehouseStock?: number) => void;
  removeLine: (lineId: string) => void;
  setReservationId: (lineId: string, reservationId: string) => void;
  releaseReservation: (lineId: string) => void;
  clearCart: () => void;
  releaseAllReservations: () => void;

  setCustomer: (customer: Customer | null) => void;

  setPaymentStatus: (status: PaymentStatus, error?: string | null) => void;
  resetPayment: () => void;
  setPaymentContext: (context: PaymentContext) => void;
  setLastSale: (sale: LastSale | null) => void;

  setSearchQuery: (q: string) => void;
  setFocusedZone: (zone: Zone) => void;
  setCustomerSearchOpen: (open: boolean) => void;
  setCustomerSearchQuery: (q: string) => void;
  setHelpOpen: (open: boolean) => void;
  setSelectedLineIndex: (index: number) => void;
  selectNextLine: () => void;
  selectPrevLine: () => void;
  selectLastLine: () => void;
  selectFirstLine: () => void;

  resetSale: () => void;
}

let lineCounter = 0;

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculatePosTotals(lines: CartLine[]) {
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.subtotal, 0));
  const taxTotal = roundMoney(
    lines.reduce((sum, line) => sum + line.subtotal * (line.taxRate / 100), 0),
  );
  const baseSubtotal = roundMoney(
    lines.reduce((sum, line) => sum + line.quantity * (line.basePrice ?? line.price), 0),
  );
  const baseTaxTotal = roundMoney(
    lines.reduce((sum, line) => {
      const unitPriceInBase =
        line.basePrice ??
        (line.catalogRate && line.catalogRate > 0
          ? roundMoney(line.price * line.catalogRate)
          : line.price);
      return sum + roundMoney(line.quantity * unitPriceInBase * (line.taxRate / 100));
    }, 0),
  );
  return {
    subtotal,
    taxTotal,
    total: roundMoney(subtotal + taxTotal),
    baseSubtotal,
    baseTaxTotal,
    baseTotal: roundMoney(baseSubtotal + baseTaxTotal),
  };
}

export function ivaLabel(lines: CartLine[]) {
  const rates = [...new Set(lines.map((line) => line.taxRate).filter((rate) => rate > 0))].sort(
    (a, b) => b - a,
  );
  return rates.length > 0 ? rates.map((rate) => `IVA ${rate}%`).join(' / ') : 'IVA';
}

export const usePosStore = create<PosStore>()(
  persist(
    (set) => ({
      session: null,
      cart: [],
      customer: null,
      payment: {
        status: 'IDLE',
        error: null,
      },
      paymentContext: {
        paymentMethodId: null,
        currencyRateId: null,
        surcharge: 0,
        transactionTax: 0,
      },
      lastSale: null,
      ui: {
        focusedZone: 'search',
        searchQuery: '',
        customerSearchOpen: false,
        customerSearchQuery: '',
        helpOpen: false,
        selectedLineIndex: -1,
      },

      openSession: (session) => set({ session }),
      closeSession: () => set({ session: null }),
      setTrainingMode: (trainingMode) =>
        set((s) => ({
          session: s.session ? { ...s.session, trainingMode } : null,
        })),

      addProduct: (product) =>
        set((s) => {
          const existing = s.cart.find((l) => l.productId === product.id);
          // Validate stock when product already exists in cart
          if (existing) {
            const warehouseStock = product.warehouseStock ?? existing.stock ?? 0;
            const newQuantity = existing.quantity + 1;
            if (newQuantity > warehouseStock && warehouseStock >= 0) {
              // Don't increment, return current state
              return s;
            }
            const cart = s.cart.map((l) =>
              l.productId === product.id
                ? {
                    ...l,
                    quantity: newQuantity,
                    subtotal: newQuantity * l.price,
                    taxRate: product.taxRate ?? l.taxRate,
                  }
                : l,
            );
            return { cart };
          }
          const id = `line-${++lineCounter}`;
          const cart = [
            ...s.cart,
            {
              id,
              productId: product.id,
              name: product.name,
              sku: product.sku,
              barcode: product.barcode,
              price: product.price,
              ...(product.basePrice !== undefined ? { basePrice: product.basePrice } : {}),
              ...(product.currency ? { currency: product.currency } : {}),
              ...(product.catalogRate !== undefined ? { catalogRate: product.catalogRate } : {}),
              quantity: 1,
              subtotal: product.price,
              inventoryBehavior: product.inventoryBehavior ?? 'RESALE',
              blockOnNoStock: product.blockOnNoStock ?? true,
              stock: product.warehouseStock ?? product.stock ?? 0,
              taxRate: product.taxRate ?? 0,
              reservationId: product.reservationId,
            },
          ];
          return { cart };
        }),

      updateQuantity: (lineId, qty, warehouseStock) =>
        set((s) => {
          const line = s.cart.find((l) => l.id === lineId);
          if (line) {
            const availableStock = warehouseStock ?? line.stock ?? 0;
            const safeQty = Math.max(1, Math.min(qty, availableStock >= 0 ? availableStock : qty));
            return {
              cart: s.cart.map((l) =>
                l.id === lineId ? { ...l, quantity: safeQty, subtotal: safeQty * l.price } : l,
              ),
            };
          }
          return s;
        }),

      removeLine: (lineId) =>
        set((s) => ({
          cart: s.cart.filter((l) => l.id !== lineId),
        })),

      setReservationId: (lineId, reservationId) =>
        set((s) => ({
          cart: s.cart.map((l) => (l.id === lineId ? { ...l, reservationId } : l)),
        })),

      releaseReservation: (lineId) =>
        set((s) => ({
          cart: s.cart.map((l) => (l.id === lineId ? { ...l, reservationId: undefined } : l)),
        })),

      releaseAllReservations: () =>
        set((s) => ({
          cart: s.cart.map((l) => ({ ...l, reservationId: undefined })),
        })),

      clearCart: () => set({ cart: [] }),

      setCustomer: (customer) => set({ customer }),

      setPaymentStatus: (status, error = null) =>
        set((s) => ({
          payment: { ...s.payment, status, error },
        })),

      resetPayment: () =>
        set({
          payment: {
            status: 'IDLE',
            error: null,
          },
        }),

      setPaymentContext: (context) => set({ paymentContext: context }),

      setLastSale: (lastSale) => set({ lastSale }),

      setSearchQuery: (q) =>
        set((s) => ({
          ui: { ...s.ui, searchQuery: q },
        })),

      setFocusedZone: (zone) =>
        set((s) => ({
          ui: { ...s.ui, focusedZone: zone },
        })),

      setCustomerSearchOpen: (open) =>
        set((s) => ({
          ui: { ...s.ui, customerSearchOpen: open },
        })),

      setCustomerSearchQuery: (q) =>
        set((s) => ({
          ui: { ...s.ui, customerSearchQuery: q },
        })),

      setHelpOpen: (open) =>
        set((s) => ({
          ui: { ...s.ui, helpOpen: open },
        })),

      setSelectedLineIndex: (index) =>
        set((s) => ({
          ui: { ...s.ui, selectedLineIndex: index },
        })),

      selectNextLine: () =>
        set((s) => {
          const max = s.cart.length - 1;
          const next = s.ui.selectedLineIndex >= max ? 0 : s.ui.selectedLineIndex + 1;
          return { ui: { ...s.ui, selectedLineIndex: next } };
        }),

      selectPrevLine: () =>
        set((s) => {
          const max = s.cart.length - 1;
          const prev = s.ui.selectedLineIndex <= 0 ? max : s.ui.selectedLineIndex - 1;
          return { ui: { ...s.ui, selectedLineIndex: prev } };
        }),

      selectLastLine: () =>
        set((s) => ({
          ui: { ...s.ui, selectedLineIndex: Math.max(0, s.cart.length - 1) },
        })),

      selectFirstLine: () =>
        set((s) => ({
          ui: { ...s.ui, selectedLineIndex: s.cart.length > 0 ? 0 : -1 },
        })),

      resetSale: () => {
        set({
          cart: [],
          customer: null,
          payment: {
            status: 'IDLE',
            error: null,
          },
          paymentContext: {
            paymentMethodId: null,
            currencyRateId: null,
            surcharge: 0,
            transactionTax: 0,
          },
          lastSale: null,
          ui: {
            focusedZone: 'search',
            searchQuery: '',
            customerSearchOpen: false,
            customerSearchQuery: '',
            helpOpen: false,
            selectedLineIndex: -1,
          },
        });
      },
    }),
    {
      name: 'pos-store',
      partialize: (state) => ({
        session: state.session,
        cart: state.cart,
        customer: state.customer,
        paymentContext: state.paymentContext,
      }),
    },
  ),
);

export const usePosTotals = () => {
  const cart = usePosStore((s) => s.cart);
  return calculatePosTotals(cart);
};
