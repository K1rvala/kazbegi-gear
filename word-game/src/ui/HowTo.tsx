import { useState } from 'react'
import { Dialog } from './Dialog.tsx'
import { Icon } from './Icon.tsx'
import { text } from './text.ts'

const SQUARES = [
  ['d', 'premium-letter-2'],
  ['t', 'premium-letter-3'],
  ['D', 'premium-word-2'],
  ['T', 'premium-word-3'],
] as const

/** Explains the rules and what the coloured squares do. */
export function HowTo() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button chip" onClick={() => setOpen(true)}>
        <Icon>❓</Icon> {text.howTo}
      </button>
      {open && (
        <Dialog title={text.howTo} toRead onClose={() => setOpen(false)}>
          <ul>
            {text.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <h3>{text.squares}</h3>
          <dl className="legend">
            {SQUARES.map(([kind, className]) => (
              <div key={kind}>
                <dt className={className}>{text.premium[kind]}</dt>
                <dd>{text.squareRules[kind]}</dd>
              </div>
            ))}
          </dl>
          <p>{text.squaresNote}</p>
          <button className="button wide" onClick={() => setOpen(false)}>
            {text.close}
          </button>
        </Dialog>
      )}
    </>
  )
}
