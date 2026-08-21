import { createContext, useContext } from 'react'

export interface LayoutActions {
  collapsed: boolean
  toggleCollapse: () => void
  openMobile: () => void
}

export const LayoutContext = createContext<LayoutActions | null>(null)

export function useLayout(): LayoutActions | null {
  return useContext(LayoutContext)
}
