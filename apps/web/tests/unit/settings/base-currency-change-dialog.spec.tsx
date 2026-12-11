import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BaseCurrencyChangeDialog } from '@/modules/settings/views/BaseCurrencyChangeDialog';

const mocks = vi.hoisted(() => ({
  preview: {
    data: undefined as any,
    isPending: false,
    isFetching: false,
    isError: false,
    error: undefined as any,
  },
  mutateAsync: vi.fn(),
  onChanged: vi.fn(),
  onClose: vi.fn(),
  previewInput: null as { target: string; pivotCurrency?: string } | null,
}));

vi.mock('@/core/components/Modal', () => ({
  Modal: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    ) : null,
}));

vi.mock('@/modules/localization/hooks/useCurrencyConfig', () => ({
  useBaseCurrencyChangePreview: (input: { target: string; pivotCurrency?: string } | null) => {
    mocks.previewInput = input;
    return mocks.preview;
  },
  useChangeBaseCurrency: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}));

describe('BaseCurrencyChangeDialog', () => {
  it('shows the preview and requires typing the target code before converting', async () => {
    mocks.preview = {
      data: {
        tenantId: 't1',
        fromCurrency: 'VES',
        toCurrency: 'COP',
        pivotCurrency: 'USD',
        rate: 80,
        rateUsages: [],
        maxRateAgeDays: 7,
        affectedCounts: { products: 2, productCostHistory: 1, productSupplier: 1 },
      },
      isPending: false,
      isFetching: false,
      isError: false,
      error: undefined,
    };
    mocks.mutateAsync.mockResolvedValue({});

    render(
      <BaseCurrencyChangeDialog
        open
        target="COP"
        currentBase="VES"
        onClose={mocks.onClose}
        onChanged={mocks.onChanged}
      />,
    );

    expect(screen.getByText('VES → COP')).toBeTruthy();
    expect(screen.getByText(/USD/)).toBeTruthy();
    expect(screen.getByText(/COL\$ 800,00/)).toBeTruthy();

    const confirm = screen.getByRole('button', {
      name: 'Convertir y cambiar base',
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Escribe COP para confirmar'), {
      target: { value: 'COP' },
    });
    expect(confirm.disabled).toBe(false);

    fireEvent.click(confirm);

    await vi.waitFor(() => {
      expect(mocks.mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          target: 'COP',
          expectedBase: 'VES',
          confirm: true,
        }),
      );
    });
    expect(mocks.onChanged).toHaveBeenCalled();
  });

  it('does not send the reference currency as pivot when it is the target', () => {
    mocks.preview = {
      data: undefined,
      isPending: false,
      isFetching: false,
      isError: false,
      error: undefined,
    };

    render(
      <BaseCurrencyChangeDialog
        open
        target="USD"
        currentBase="VES"
        pivotCurrency="USD"
        onClose={mocks.onClose}
        onChanged={mocks.onChanged}
      />,
    );

    expect(mocks.previewInput).toEqual({ target: 'USD' });
  });

  it('shows the API error when no fresh rate is available', () => {
    mocks.preview = {
      data: undefined,
      isPending: false,
      isFetching: false,
      isError: true,
      error: {
        response: { data: { message: 'No hay una tasa vigente para convertir VES a COP.' } },
      },
    };

    render(
      <BaseCurrencyChangeDialog
        open
        target="COP"
        currentBase="VES"
        onClose={mocks.onClose}
        onChanged={mocks.onChanged}
      />,
    );

    expect(screen.getByText(/No hay una tasa vigente/)).toBeTruthy();
  });
});
