import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Tabs } from '@/core/components/Tabs';

const items = [
  { id: 'all', label: 'Todas', count: 3 },
  { id: 'stock', label: 'Stock' },
];

afterEach(cleanup);

describe('Tabs', () => {
  it('renders the unified underlined style at medium size by default', () => {
    render(
      <MemoryRouter>
        <Tabs items={items} value="all" onValueChange={vi.fn()} ariaLabel="Filtros" />
      </MemoryRouter>,
    );

    const tablist = screen.getByRole('tablist', { name: 'Filtros' });
    expect(tablist.className).toContain('border-b');

    const all = screen.getByRole('tab', { name: /Todas/ });
    expect(all.getAttribute('aria-selected')).toBe('true');
    expect(all.className).toContain('border-accent');
    expect(all.className).toContain('text-sm');
    expect(all.className).toContain('px-4');
  });

  it('supports compact size and reports selection', async () => {
    const onValueChange = vi.fn();
    render(
      <MemoryRouter>
        <Tabs items={items} value="all" onValueChange={onValueChange} size="sm" />
      </MemoryRouter>,
    );

    const stock = screen.getByRole('tab', { name: 'Stock' });
    expect(stock.className).toContain('text-xs');
    expect(stock.className).toContain('px-2.5');

    await userEvent.click(stock);
    expect(onValueChange).toHaveBeenCalledWith('stock');
  });

  it('marks route tabs as active and navigable', () => {
    render(
      <MemoryRouter initialEntries={['/localization/currency-rates']}>
        <Tabs
          items={[
            { id: 'taxes', to: '/localization/taxes', end: true, label: 'Impuestos' },
            {
              id: 'currency-rates',
              to: '/localization/currency-rates',
              end: true,
              label: 'Tasas de cambio',
            },
          ]}
          size="sm"
        />
      </MemoryRouter>,
    );

    const taxes = screen.getByRole('tab', { name: 'Impuestos' });
    const rates = screen.getByRole('tab', { name: 'Tasas de cambio' });
    expect(taxes.getAttribute('href')).toBe('/localization/taxes');
    expect(taxes.getAttribute('aria-selected')).toBe('false');
    expect(rates.getAttribute('aria-selected')).toBe('true');
    expect(rates.className).toContain('border-accent');
  });
});
