import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { usePosBranchId } from '@/modules/pos/hooks/usePosBranchId';

const fixtures = vi.hoisted(() => ({
  cashRegisters: [] as Array<{ id: string; branchId?: string }>,
  cashRegisterId: null as string | null,
}));

vi.mock('@/modules/cash/hooks/useCashRegisters', () => ({
  useCashRegisters: () => ({ data: fixtures.cashRegisters }),
}));

vi.mock('@/modules/pos/store/pos-store', () => ({
  usePosStore: (
    selector: (state: { session: { cashRegisterId: string | null } | null }) => unknown,
  ) =>
    selector({
      session: fixtures.cashRegisterId ? { cashRegisterId: fixtures.cashRegisterId } : null,
    }),
}));

describe('usePosBranchId', () => {
  it('resuelve la sucursal de la caja activa', () => {
    fixtures.cashRegisterId = 'reg-1';
    fixtures.cashRegisters = [{ id: 'reg-1', branchId: 'branch-1' }];

    const { result } = renderHook(() => usePosBranchId());

    expect(result.current).toBe('branch-1');
  });

  it('devuelve undefined cuando la caja activa no tiene sucursal', () => {
    fixtures.cashRegisterId = 'reg-1';
    fixtures.cashRegisters = [{ id: 'reg-1' }];

    const { result } = renderHook(() => usePosBranchId());

    expect(result.current).toBeUndefined();
  });
});
