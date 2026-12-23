import type { ReactNode } from 'react'
import { text } from './text.ts'

/** A screen with the game's name and a message or choices. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <main className="notice">
    <h1>{text.title}</h1>
    {children}
  </main>
)
