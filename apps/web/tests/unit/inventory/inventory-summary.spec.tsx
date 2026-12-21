import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useAuthStore } from '@/core/auth/store';
import { InventorySummaryCards } from '@/modules/inventory/components/InventorySummaryCards';
import type { InventorySummary } from '@/modules/inventory/hooks/useInventorySummary';
import api from '@/shared/lib/api/client';
import { formatMoney } from '@/shared/lib/format';

vi.mock('@/shared/lib/api/client', () => ({ default: { get: vi.fn() } }));

const summary: InventorySummary = {
  totalProducts: 2486,
  stockHealth: { healthy: 1846, low: 444, out: 6, overstock: 190 },
  valuation: {
    currency: 'USD',
    totalValue: 45000,
    categories: [
      { categoryId: 'tools', name: 'Herramientas', value: 30000 },
      { categoryId: 'plumbing', name: 'Plomería', value: 10000 },
      { categoryId: null, name: null, value: 5000 },
    ],
  },
  coverage: {
    periodDays: 30,
    medianDays: 24.5,
    under7: 40,
    from7to30: 100,
    over30: 200,
    noSales: 2146,
  },
};

function renderCards() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <InventorySummaryCards />
    </QueryClientProvider>,
  );
  return client;
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  useAuthStore.setState({ user: null });
});

describe('inventory summary cards', () => {
  it('shows three proportional stock segments and counts with labels', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Salud del stock' });
    for (const label of ['Saludable', 'Bajo', 'Sin stock']) {
      expect(within(card).getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(within(card).queryByText('Sobrestock')).toBeNull();
    expect(within(card).getByText('1.846')).toBeTruthy();
    expect(within(card).getByText('444')).toBeTruthy();
    expect(within(card).getByText('6')).toBeTruthy();
    expect(within(card).queryByText('190')).toBeNull();
    expect(within(card).getByText('74%')).toBeTruthy();
    expect(within(card).getAllByText('Saludable').length).toBeGreaterThan(1);
    const bar = card.querySelector('[aria-label*="Saludable: 74"]')!;
    const segments = Array.from(bar.children) as HTMLElement[];
    expect(segments).toHaveLength(3);
    expect(parseFloat(segments[0].style.width)).toBeCloseTo((1846 / 2486) * 100);
    expect(parseFloat(segments[2].style.width)).toBeCloseTo((6 / 2486) * 100);
    expect(api.get).toHaveBeenCalledWith('/inventory/products/summary');
  });

  it('displays category values in descending order and proportional bar widths', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const list = within(card).getByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Herramientas'),
      expect.stringContaining('Plomería'),
      expect.stringContaining('Sin categoría'),
    ]);
    const bars = within(list).getAllByRole('listitem');
    expect(
      parseFloat(
        (bars[0].querySelector('[aria-label]')!.firstElementChild as HTMLElement).style.width,
      ),
    ).toBeCloseTo((30000 / 45000) * 100);
    expect(
      parseFloat(
        (bars[1].querySelector('[aria-label]')!.firstElementChild as HTMLElement).style.width,
      ),
    ).toBeCloseTo((10000 / 45000) * 100);
    expect(within(card).getByTitle('Herramientas')).toBeTruthy();
  });

  it('places total valuation beside title and subtitle in the KPI header', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const title = within(card).getByRole('heading', { name: 'Valor del inventario por categoría' });
    const header = title.parentElement?.parentElement?.parentElement;
    expect(header).toBeTruthy();
    expect(header!.textContent).toContain(
      formatMoney(summary.valuation.totalValue, summary.valuation.currency),
    );
    expect(within(header!).getByText('Costo total de compra · 3 categorías')).toBeTruthy();
    const total = within(header!).getByText('45,000.00');
    expect(total.className).toContain('text-[22px]');
  });

  it('places each KPI1 percentage to the right of its bar', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const firstBar = card.querySelector('[aria-label="Herramientas: 67%"]')!;
    const row = firstBar.parentElement;
    expect(row.className).toContain('flex');
    const percentage = within(row).getByText('67%');
    expect(percentage.className).toContain('shrink-0');
    expect(percentage.className).toContain('text-right');
    expect(firstBar.className).toContain('flex-1');
    expect(firstBar.className).not.toContain('w-full');
  });

  it('renders a responsive bold KPI1 donut without removing breakdown content', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const donut = Array.from(card.querySelectorAll('svg')).find((svg) =>
      svg.querySelector('circle[pathLength="100"]'),
    );
    expect(donut?.getAttribute('width')).toBe('96');
    expect(donut?.getAttribute('height')).toBe('96');
    expect(donut?.getAttribute('class')).toContain('w-[72px]');
    expect(donut?.getAttribute('class')).toContain('h-[72px]');
    expect(donut?.getAttribute('class')).toContain('lg:w-[96px]');
    expect(donut?.getAttribute('class')).toContain('lg:h-[96px]');
    expect(donut?.querySelector('circle[pathLength="100"]')?.getAttribute('stroke-width')).toBe(
      '4',
    );
  });

  it('limits category rows to four and reports the hidden ones', async () => {
    const categories = Array.from({ length: 7 }, (_, i) => ({
      categoryId: `cat-${i + 1}`,
      name: `Categoría ${i + 1}`,
      value: 1000 - i * 10,
    }));
    vi.mocked(api.get).mockResolvedValue({
      data: {
        ...summary,
        valuation: {
          currency: 'USD',
          totalValue: categories.reduce((sum, c) => sum + c.value, 0),
          categories,
        },
      },
    });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const rows = within(card).getAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain('Categoría 1');
    expect(rows[3].textContent).toContain('Categoría 4');
    expect(within(card).getByText('+3 más')).toBeTruthy();
    expect(within(card).queryByText('Categoría 5')).toBeNull();
    expect(card.textContent).toContain(formatMoney(6790, 'USD'));
  });

  it('formats valuation values with the decimals of their currency', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        ...summary,
        valuation: {
          currency: 'VES',
          totalValue: 11451.7,
          categories: [{ categoryId: 'tools', name: 'Herramientas', value: 652.5 }],
        },
      },
    });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    expect(card.textContent).toContain('Bs. 11.451,70');
    expect(card.textContent).toContain('Bs. 652,50');
  });

  it('omits categories with zero value from the valuation breakdown', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        ...summary,
        valuation: {
          currency: 'USD',
          totalValue: 40000,
          categories: [
            { categoryId: 'tools', name: 'Herramientas', value: 30000 },
            { categoryId: 'empty', name: 'Sin movimiento', value: 0 },
            { categoryId: 'plumbing', name: 'Plomería', value: 10000 },
          ],
        },
      },
    });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Herramientas'),
      expect.stringContaining('Plomería'),
    ]);
    expect(within(card).queryByText('Sin movimiento')).toBeNull();
  });

  it('lays out four category items in two columns', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Valor del inventario por categoría' });
    const list = within(card).getByRole('list');
    expect(list.className).toContain('grid');
    expect(list.className).toContain('grid-cols-2');
    for (const row of within(list).getAllByRole('listitem')) {
      expect(row.className).toContain('min-w-0');
    }
  });

  it('uses a flexible inner layout without overflowing card tracks', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Días de cobertura' });
    expect(card.className).toContain('min-w-0');
    expect(card.children[1]?.className).toContain('flex-1');
  });

  it('shows median coverage and the two summary stats without mixing stock units', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    const card = await screen.findByRole('region', { name: 'Días de cobertura' });
    expect(within(card).getByText('24,5')).toBeTruthy();
    expect(within(card).getByText('días')).toBeTruthy();
    expect(within(card).getByText('Mediana últimos 30 días')).toBeTruthy();
    expect(within(card).getByText('200 items > 30d')).toBeTruthy();
    expect(within(card).getByText('2.146 Sin ventas')).toBeTruthy();
    expect(within(card).queryByText('Menos de 7 días')).toBeNull();
    expect(within(card).queryByText('7 a 30 días')).toBeNull();
  });

  it('shows empty valuation and unavailable coverage without fabricated data', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        totalProducts: 0,
        stockHealth: { healthy: 0, low: 0, out: 0, overstock: 0 },
        valuation: { currency: 'VED', totalValue: 0, categories: [] },
        coverage: {
          periodDays: 30,
          medianDays: null,
          under7: 0,
          from7to30: 0,
          over30: 0,
          noSales: 0,
        },
      },
    });
    renderCards();
    expect(await screen.findByText('Sin productos activos')).toBeTruthy();
    expect(screen.getByText('Sin existencias para valorar')).toBeTruthy();
    expect(screen.getByText('Sin ventas recientes para estimar cobertura')).toBeTruthy();
  });

  it('reserves space while loading', () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
    renderCards();
    expect(screen.getByRole('status').textContent).toBe('Cargando resumen de inventario');
    expect(screen.queryByText('0')).toBeNull();
  });

  it('allows retrying a failed summary request', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('offline'));
    renderCards();
    expect(await screen.findByRole('alert')).toBeTruthy();
    vi.mocked(api.get).mockResolvedValueOnce({ data: summary });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('region', { name: 'Salud del stock' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('uses English translations and number formatting for English users', async () => {
    useAuthStore.setState({
      user: {
        id: 'user',
        email: '',
        name: '',
        locale: 'en',
        tenantId: 'tenant',
        enabledModules: [],
      },
    });
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    renderCards();
    expect(await screen.findByText('1,846')).toBeTruthy();
    expect(screen.getByText('Total purchase cost · 3 categories')).toBeTruthy();
    expect(screen.getByText('24.5')).toBeTruthy();
  });

  it('refreshes when inventory mutations invalidate inventory queries', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: summary });
    const client = renderCards();
    await screen.findByRole('region', { name: 'Salud del stock' });
    await client.invalidateQueries({ queryKey: ['inventory'] });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });
});
