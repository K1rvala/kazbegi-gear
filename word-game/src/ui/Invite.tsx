import { useState, type ReactNode } from 'react'
import { Home } from './Home.tsx'
import { Notice } from './Notice.tsx'
import { text } from './text.ts'

/** Shown to the first player until someone opens the link, which is this page's address. */
export function Invite({ turnSeconds, children }: { turnSeconds: number | null; children: ReactNode }) {
  const [copied, setCopied] = useState(false)
  const link = location.href
  return (
    <Notice>
      <h2>{text.inviteTitle}</h2>
      <p>{text.inviteHelp}</p>
      {turnSeconds !== null && (
        <p>
          {text.turnLimit}: {text.turnLimitOf(turnSeconds)}. {text.clockStarts}
        </p>
      )}
      <input
        className="link-box"
        readOnly
        value={link}
        aria-label={text.inviteLink}
        onFocus={(event) => event.target.select()}
      />
      <div className="actions">
        <button
          className="button primary"
          onClick={() => {
            // If the browser refuses, the link is there to copy by hand.
            navigator.clipboard?.writeText(link).then(() => setCopied(true), () => {})
          }}
        >
          {copied ? text.copied : text.copy}
        </button>
        {'share' in navigator && (
          <button
            className="button"
            onClick={() => void navigator.share({ title: text.title, url: link }).catch(() => {})}
          >
            {text.share}
          </button>
        )}
      </div>
      <p role="status">{text.waitingToJoin}</p>
      {children}
      <Home />
    </Notice>
  )
}
