import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Combobox } from '@/core/components/Combobox';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'es' }),
}));

afterEach(cleanup);

const options = [
  { id: 'cat-1', name: 'Categoría General' },
  { id: 'cat-2', name: 'Herramientas' },
  { id: 'cat-3', name: 'Electricidad' },
];

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <Combobox
      id="test-combobox"
      value={value}
      onChange={setValue}
      options={options}
      aria-label="Categorías"
    />
  );
}

describe('Combobox', () => {
  it('opens the listbox with all options on focus', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('combobox', { name: 'Categorías' }));
    const listbox = screen.getByRole('list', { name: 'Categorías' });
    expect(listbox).toBeDefined();
    expect(within(listbox).getAllByRole('button')).toHaveLength(3);
  });

  it('filters options ignoring case and accents while typing', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Categorías' });
    await user.click(input);
    const listbox = screen.getByRole('list', { name: 'Categorías' });
    await user.type(input, 'CATEGORIA');
    expect(within(listbox).getAllByRole('button')).toHaveLength(1);
    expect(within(listbox).getByRole('button', { name: 'Categoría General' })).toBeDefined();
    await user.clear(input);
    await user.type(input, 'electri');
    expect(within(listbox).getAllByRole('button')).toHaveLength(1);
    expect(within(listbox).getByRole('button', { name: 'Electricidad' })).toBeDefined();
  });

  it('shows the empty state when nothing matches', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Categorías' });
    await user.click(input);
    await user.type(input, 'zzzz');
    const listbox = screen.getByRole('list', { name: 'Categorías' });
    expect(within(listbox).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('common.noResults')).toBeDefined();
  });

  it('selects with arrow keys and Enter', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Categorías' }) as HTMLInputElement;
    await user.click(input);
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(input.value).toBe('Herramientas');
    expect(screen.queryByRole('list', { name: 'Categorías' })).toBeNull();
  });

  it('selects on option click and closes the list', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Categorías' }) as HTMLInputElement;
    await user.click(input);
    const listbox = screen.getByRole('list', { name: 'Categorías' });
    await user.click(within(listbox).getByRole('button', { name: 'Electricidad' }));
    expect(input.value).toBe('Electricidad');
    expect(screen.queryByRole('list', { name: 'Categorías' })).toBeNull();
  });

  it('clears the selection with the clear button', async () => {
    const user = userEvent.setup();
    render(<Harness initial="cat-2" />);
    const input = screen.getByRole('combobox', { name: 'Categorías' }) as HTMLInputElement;
    expect(input.value).toBe('Herramientas');
    await user.click(screen.getByRole('button', { name: 'common.clear' }));
    expect(input.value).toBe('');
  });

  it('closes with Escape without changing the selection', async () => {
    const user = userEvent.setup();
    render(<Harness initial="cat-2" />);
    const input = screen.getByRole('combobox', { name: 'Categorías' }) as HTMLInputElement;
    await user.click(input);
    await user.type(input, 'elec');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('list', { name: 'Categorías' })).toBeNull();
    expect(input.value).toBe('Herramientas');
  });
});
