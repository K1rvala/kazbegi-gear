import { useState } from 'react'
import { LEVELS, type Level } from '../game/bot.ts'
import { Radios } from './Radios.tsx'
import { loadLevel, saveLevel } from './storage.ts'
import { text } from './text.ts'

/** Starts a game on this device: against the computer, or for two (no level). */
export function Opponents({ onStart }: { onStart: (computer?: Level) => void }) {
  const [level, setLevel] = useState<Level>(() => LEVELS.find((l) => l === loadLevel()) ?? 'easy')
  return (
    <div className="choices">
      <button
        className="button primary"
        onClick={() => {
          saveLevel(level)
          onStart(level)
        }}
      >
        {text.playComputer}
      </button>
      <Radios
        legend={text.level}
        options={LEVELS}
        value={level}
        label={(option) => text.levels[option]}
        onChange={setLevel}
      />
      <button className="button" onClick={() => onStart()}>
        {text.playTogether}
      </button>
    </div>
  )
}
