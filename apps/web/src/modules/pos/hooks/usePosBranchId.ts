import { useCashRegisters } from '@/modules/cash/hooks/useCashRegisters';

import { usePosStore } from '../store/pos-store';

export function usePosBranchId() {
  const cashRegisterId = usePosStore((state) => state.session?.cashRegisterId);
  const { data: cashRegisters = [] } = useCashRegisters();
  return cashRegisters.find((register) => register.id === cashRegisterId)?.branchId;
}
