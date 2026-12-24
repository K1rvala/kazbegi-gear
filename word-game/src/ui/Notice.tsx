import type { ReactNode } from 'react'
import { Logo } from './Logo.tsx'

/** A screen with the game's name and a message or choices. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <main className="notice">
    <Logo />
    {children}
  </main>
)
