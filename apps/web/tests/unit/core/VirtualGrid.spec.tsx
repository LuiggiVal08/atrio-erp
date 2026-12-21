import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';

afterEach(cleanup);
import { VirtualGrid } from '@/core/components/VirtualGrid';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

vi.mock('@/core/auth/store', () => ({
  useAuthStore: () => ({ user: { locale: 'es' } }),
}));

interface MockRow {
  id: number;
  name: string;
  value: number;
}

const columns = [
  { key: 'id' as const, label: 'ID', width: 80 },
  { key: 'name' as const, label: 'Name', width: 200, sortable: true },
  { key: 'value' as const, label: 'Value', width: 120, sortable: true, align: 'right' as const },
];

function generateRows(count: number): MockRow[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    name: `Item ${i + 1}`,
    value: Math.random() * 1000,
  }));
}

describe('VirtualGrid', () => {
  it('renders empty state when data is empty', () => {
    const { container } = render(
      <VirtualGrid data={[]} columns={columns} emptyMessage="No items" />,
    );
    expect(container.textContent).toContain('No items');
  });

  it('renders loading state', () => {
    const { container } = render(<VirtualGrid data={[]} columns={columns} loading />);
    expect(container.firstElementChild.getAttribute('aria-label')).toBe('common.loading');
  });

  it('renders small dataset without virtualization', () => {
    const data = generateRows(10);
    const { container } = render(<VirtualGrid data={data} columns={columns} />);
    expect(container.textContent).toContain('Item 1');
    expect(container.textContent).toContain('Item 10');
  });

  it('renders 10,000 rows without virtualization crash', () => {
    const data = generateRows(10000);
    const { container } = render(<VirtualGrid data={data} columns={columns} virtualized={false} />);
    expect(container.textContent).toContain('Item 1');
    expect(container.textContent).toContain('Item 10000');
  });

  it('renders with virtualization enabled and 10k rows', () => {
    const data = generateRows(10000);
    const { container } = render(<VirtualGrid data={data} columns={columns} virtualized />);
    expect(container.querySelector('table')).not.toBeNull();
  });

  it('calls onSort when sortable column header is clicked', () => {
    const onSort = vi.fn();
    const data = generateRows(5);
    const { container } = render(<VirtualGrid data={data} columns={columns} onSort={onSort} />);
    const nameHeader = container.querySelector('th:nth-child(2)');
    const sortButton = nameHeader?.querySelector('button');
    expect(sortButton).not.toBeNull();
    sortButton?.click();
    expect(onSort).toHaveBeenCalledWith('name', 'asc');
  });

  it('exposes a focusable sort action and announces the direction', () => {
    const onSort = vi.fn();
    render(
      <VirtualGrid
        data={generateRows(2)}
        columns={columns}
        onSort={onSort}
        sortColumn="name"
        sortDirection="asc"
      />,
    );
    const button = screen.getByRole('button', { name: 'Name' });
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(button);
    expect(onSort).toHaveBeenCalledWith('name', 'desc');
  });

  it('supports sorting without an external sort handler', () => {
    const data = [
      { id: 1, name: 'Beta', value: 2 },
      { id: 2, name: 'Alpha', value: 1 },
    ];
    const { container } = render(<VirtualGrid data={data} columns={columns} />);
    const nameHeader = container.querySelector('th:nth-child(2)');
    const sortButton = nameHeader?.querySelector('button');
    expect(sortButton).not.toBeNull();
    expect(container.querySelector('thead svg')).not.toBeNull();

    if (sortButton) fireEvent.click(sortButton);

    expect(nameHeader?.getAttribute('aria-sort')).toBe('ascending');
    expect(container.querySelector('tbody tr')?.textContent).toContain('Alpha');
  });

  it('does not activate a row when Enter originates in a nested control', () => {
    const onRowClick = vi.fn();
    render(
      <VirtualGrid
        data={[{ id: 1 }]}
        columns={[{ key: 'id', label: 'ID', render: () => <button>Action</button> }]}
        onRowClick={onRowClick}
      />,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Action' }), { key: 'Enter' });
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('applies row-specific classes', () => {
    const { container } = render(
      <VirtualGrid
        data={generateRows(2)}
        columns={columns}
        getRowClassName={(row) => (row.id === 1 ? 'audit-critical' : '')}
      />,
    );
    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].className).toContain('audit-critical');
    expect(rows[1].className).not.toContain('audit-critical');
  });

  it('renders sort icons on active sort column', () => {
    const data = generateRows(5);
    const { container } = render(
      <VirtualGrid
        data={data}
        columns={columns}
        sortColumn="name"
        sortDirection="asc"
        onSort={vi.fn()}
      />,
    );
    const svgs = container.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);
  });

  it('toggles a single row without activating the row', () => {
    const onToggleRow = vi.fn();
    const onRowClick = vi.fn();
    render(
      <VirtualGrid
        data={generateRows(2)}
        columns={columns}
        onRowClick={onRowClick}
        selection={{
          getRowKey: (row) => String(row.id),
          isSelected: () => false,
          onToggleRow,
          onToggleAll: vi.fn(),
          getRowLabel: (row) => `Select ${row.name}`,
          selectAllLabel: 'Select all rows',
        }}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Item 1' }));
    expect(onToggleRow).toHaveBeenCalledTimes(1);
    expect(onToggleRow.mock.calls[0][0].id).toBe(1);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('toggles all visible rows from the header checkbox', () => {
    const data = generateRows(3);
    const onToggleAll = vi.fn();
    render(
      <VirtualGrid
        data={data}
        columns={columns}
        selection={{
          getRowKey: (row) => String(row.id),
          isSelected: () => false,
          onToggleRow: vi.fn(),
          onToggleAll,
          getRowLabel: (row) => `Select ${row.name}`,
          selectAllLabel: 'Select all rows',
        }}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }));
    expect(onToggleAll).toHaveBeenCalledWith(data);
  });

  it('shows indeterminate state on the header checkbox for partial selection', () => {
    render(
      <VirtualGrid
        data={generateRows(2)}
        columns={columns}
        selection={{
          getRowKey: (row) => String(row.id),
          isSelected: (row) => row.id === 1,
          onToggleRow: vi.fn(),
          onToggleAll: vi.fn(),
          getRowLabel: (row) => `Select ${row.name}`,
          selectAllLabel: 'Select all rows',
        }}
      />,
    );
    const headerCheckbox = screen.getByRole('checkbox', {
      name: 'Select all rows',
    }) as HTMLInputElement;
    expect(headerCheckbox.indeterminate).toBe(true);
    expect(
      (screen.getByRole('checkbox', { name: 'Select Item 1' }) as HTMLInputElement).checked,
    ).toBe(true);
  });
});
