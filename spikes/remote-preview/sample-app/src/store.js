import { create } from 'zustand';
export const useStore = create((s) => ({ n: 0, inc: () => s && useStore.setState((x) => ({ n: x.n + 1 })) }));
