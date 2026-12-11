import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        'inventory.nav.aria': 'Secciones de inventario',
        'inventory.nav.stock': 'Existencias y movimientos',
        'inventory.nav.transfers': 'Traslados',
        'production.title': 'Producción',
        'inventory.nav.reorderPoints': 'Puntos de reorden',
        'inventory.nav.warehouses': 'Almacenes',
        'inventory.nav.branches': 'Sucursales',
        'inventory.nav.products': 'Productos',
        'inventory.nav.brands': 'Marcas',
        'inventory.nav.categories': 'Categorías',
      };
      return translations[key] ?? key;
    },
  }),
}));

vi.mock('@/modules/inventory/views/StockMovementsView', () => ({
  StockMovementsView: () => <div>Stock view</div>,
}));

import { InventoryModule } from '@/modules/inventory';

describe('InventoryModule', () => {
  it('uses the unified tab style for every inventory section', () => {
    render(
      <MemoryRouter initialEntries={['/inventory/stock']}>
        <Routes>
          <Route path="/inventory/*" element={<InventoryModule />} />
        </Routes>
      </MemoryRouter>,
    );

    const tablist = screen.getByRole('tablist', { name: 'Secciones de inventario' });
    expect(tablist.className).toContain('border-b');

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Existencias y movimientos',
      'Traslados',
      'Producción',
      'Puntos de reorden',
      'Almacenes',
      'Sucursales',
      'Productos',
      'Marcas',
      'Categorías',
    ]);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].className).toContain('border-accent');
    expect(tabs[0].className).toContain('text-xs');
    expect(screen.getByText('Stock view')).toBeTruthy();
  });
});
