import { create } from 'zustand';

interface DemoModalState {
  open: boolean;
  openDemo: () => void;
  closeDemo: () => void;
}

export const useDemoModalStore = create<DemoModalState>((set) => ({
  open: false,
  openDemo: () => set({ open: true }),
  closeDemo: () => set({ open: false }),
}));
