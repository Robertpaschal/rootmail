"use client";

import { createContext, useContext } from "react";

const PurchasesOpen = createContext(true);

/** Whether paid plans can be bought today, for every button that would lead to one. */
export function PurchasesProvider({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <PurchasesOpen.Provider value={open}>{children}</PurchasesOpen.Provider>;
}

export const usePurchasesOpen = () => useContext(PurchasesOpen);
