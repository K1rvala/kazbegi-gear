import { useState } from 'react'
import { isMuted, setMuted } from './sounds.ts'
import { text } from './text.ts'

export function SoundToggle() {
  const [silent, setSilent] = useState(isMuted)
  return (
    <button
      className="link"
      onClick={() => {
        setMuted(!silent)
        setSilent(!silent)
      }}
    >
      {silent ? text.soundOff : text.soundOn}
    </button>
  )
}
