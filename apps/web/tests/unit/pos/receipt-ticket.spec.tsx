import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThermalReceipt } from '@/modules/pos/components/ThermalReceipt';
import type { LastSale } from '@/modules/pos/store/pos-store';

const sale = {
  total: 2486.29,
  subtotal: 16.8,
  taxTotal: 2.69,
  baseSubtotal: 1680,
  baseTaxTotal: 269,
  surchargeTotal: 0,
  transactionTaxTotal: 537.29,
  change: 0,
  changeCurrency: 'USD',
  currency: 'USD',
  baseCurrency: 'VES',
  documentToBaseRate: 100,
  baseTotal: 1949,
  baseSurchargeTotal: 0,
  baseChange: 0,
  offline: false,
  documentId: 'FAC-0001',
  orderId: 'order-1',
  date: '2026-11-28T12:34:00.000Z',
  branchName: 'Sucursal Central',
  cashierName: 'Ana Pérez',
  cashRegisterName: 'Caja 1',
  customerName: 'Cliente Ejemplo',
  customerTaxId: 'J-123456789',
  items: [
    {
      name: 'Cinta adhesiva',
      sku: 'CINTA-01',
      quantity: 2,
      unitPrice: 5.2,
      subtotal: 10.4,
      baseUnitPrice: 520,
      baseSubtotal: 1040,
      taxRate: 16,
    },
  ],
  payments: [
    {
      label: 'Efectivo',
      amount: 20,
      currency: 'USD',
      reference: '123',
    },
  ],
} as unknown as LastSale;

describe('ThermalReceipt', () => {
  it('muestra todos los montos en la moneda base y oculta el detalle de pagos', () => {
    const { container } = render(<ThermalReceipt sale={sale} />);

    expect(container.querySelector('.thermal-ticket')).toBeInTheDocument();
    expect(screen.getByText('Sucursal Central')).toBeInTheDocument();
    expect(screen.getAllByText('Ana Pérez')).toHaveLength(1);
    expect(screen.getByText('Caja 1')).toBeInTheDocument();
    expect(screen.getByText('FAC-0001')).toBeInTheDocument();
    expect(screen.getByText('Cliente Ejemplo')).toBeInTheDocument();
    expect(screen.getByText('J-123456789')).toBeInTheDocument();

    expect(screen.getByText('Cinta adhesiva')).toBeInTheDocument();
    expect(screen.getByText('2 x Bs. 520,00')).toBeInTheDocument();
    expect(screen.getByText('Bs. 1.040,00')).toBeInTheDocument();
    expect(screen.getByText('Subtotal')).toBeInTheDocument();
    expect(screen.getByText('Bs. 1.680,00')).toBeInTheDocument();
    expect(screen.getByText('IVA 16 %')).toBeInTheDocument();
    expect(screen.getByText('Bs. 269,00')).toBeInTheDocument();
    expect(screen.getByText('IGTF 3 %')).toBeInTheDocument();
    expect(screen.getByText('Bs. 537,29')).toBeInTheDocument();
    expect(screen.getByText('Bs. 2.486,29')).toBeInTheDocument();
    expect(screen.queryByText('Pagos')).not.toBeInTheDocument();
    expect(screen.queryByText('Efectivo')).not.toBeInTheDocument();
    expect(screen.queryByText('Ref. 123')).not.toBeInTheDocument();
    expect(screen.getByText('Gracias por su compra')).toBeInTheDocument();
  });
});
