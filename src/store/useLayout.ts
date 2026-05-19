import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LayoutId } from "../types";

interface LayoutStore {
  activeLayout: LayoutId;
  setLayout: (id: LayoutId) => void;
}

export const useLayout = create<LayoutStore>()(
  persist(
    (set) => ({
      activeLayout: 1,
      setLayout: (id) => set({ activeLayout: id }),
    }),
    { name: "educast-layout" }
  )
);
