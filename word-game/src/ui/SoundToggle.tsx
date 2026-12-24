import { useState } from 'react'
import { Icon } from './Icon.tsx'
import { isMuted, setMuted } from './sounds.ts'
import { text } from './text.ts'

export function SoundToggle() {
  const [silent, setSilent] = useState(isMuted)
  return (
    <button
      className="button chip"
      onClick={() => {
        setMuted(!silent)
        setSilent(!silent)
      }}
    >
      <Icon>{silent ? '🔇' : '🔊'}</Icon> {silent ? text.soundOff : text.soundOn}
    </button>
  )
}
