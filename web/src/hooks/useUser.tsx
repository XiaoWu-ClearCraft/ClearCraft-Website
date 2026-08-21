import { createContext, useContext, type ReactNode } from 'react'
import type { UserInfo } from '../lib/types'

const UserContext = createContext<UserInfo | null>(null)

export function UserProvider({ user, children }: { user: UserInfo | null; children: ReactNode }) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>
}

export function useUser(): UserInfo | null {
  return useContext(UserContext)
}
