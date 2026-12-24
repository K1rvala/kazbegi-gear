import { useState } from 'react'
import { Dialog } from './Dialog.tsx'
import { Icon } from './Icon.tsx'
import { text } from './text.ts'

const SOURCES = [
  { who: 'Gabriel Margiani', what: 'ka_GE.spell', url: 'https://github.com/gamag/ka_GE.spell', licence: 'MIT' },
  { who: 'Dato Bumbeishvili', what: 'GeoWordsDatabase', url: 'https://github.com/bumbeishvili/GeoWordsDatabase', licence: 'MIT' },
  { who: 'Kevin Scannell', what: 'An Crúbadán', url: 'http://crubadan.org/', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' },
]

/**
 * Names the authors of the word list. Their licences require it, CC BY 4.0 also that
 * it says the list was changed. Every screen that offers the game must show this.
 */
export function Credits() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button chip" onClick={() => setOpen(true)}>
        <Icon>📖</Icon> {text.credits}
      </button>
      {open && (
        <Dialog title={text.credits} onClose={() => setOpen(false)}>
          <p>{text.creditsNote}</p>
          <ul>
            {SOURCES.map(({ who, what, url, licence, licenceUrl }) => (
              <li key={who}>
                {who}, <Outside href={url}>{what}</Outside> (
                {licenceUrl ? <Outside href={licenceUrl}>{licence}</Outside> : licence})
              </li>
            ))}
          </ul>
          <p>
            <Outside href={`${import.meta.env.BASE_URL}licenses.txt`}>{text.licences}</Outside>
          </p>
          <button className="button" onClick={() => setOpen(false)}>
            {text.close}
          </button>
        </Dialog>
      )}
    </>
  )
}

const Outside = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
)
