import { createContext } from 'react'

export interface MenuState {
  /** Id of the highlighted item, once the menu has finished typing. */
  selected: string | null
  /** False while the items are still typing. */
  ready: boolean
  direction: 'column' | 'row'
  variant: 'list' | 'dashboard'
  register(id: string, activate: () => void, value?: string, hotkey?: string): () => void
  select(id: string): void
  highlight(value: string | undefined): void
}

/** In its own file so Peek.tsx can join a menu without importing Menu.tsx. */
export const MenuContext = createContext<MenuState | null>(null)
