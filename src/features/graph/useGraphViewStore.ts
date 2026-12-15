import { create } from 'zustand';
import type { LayoutHints } from './routingEngine';
export const useGraphViewStore = create<{
  sizes: Record<string, { width: number; height: number }>;
  layout?: LayoutHints;
}>()(() => ({ sizes: {} }));
