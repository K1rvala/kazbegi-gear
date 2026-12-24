import { useEffect, useRef, useState } from 'react'
import type { PlayerIndex } from '../game/game.ts'
import { MESSAGES, type Message, type OnlineGame } from '../online/protocol.ts'
import { Dialog } from './Dialog.tsx'
import { Icon } from './Icon.tsx'
import { play } from './sounds.ts'
import { text } from './text.ts'

const SHOWN_MS = 7000

/** Tells which messages are new and should be read out loud; the others only leave a mark. */
export function useFresh(said: OnlineGame['said'] | undefined, me: PlayerIndex) {
  const [fresh, setFresh] = useState<readonly [boolean, boolean]>([false, false])
  const seen = useRef<readonly [number, number]>([0, 0])
  const one = said?.[0]?.at ?? 0
  const two = said?.[1]?.at ?? 0
  useEffect(() => {
    const now = [one, two] as const
    const news = [one > seen.current[0], two > seen.current[1]] as const
    if (!news[0] && !news[1]) return
    seen.current = [Math.max(one, seen.current[0]), Math.max(two, seen.current[1])]
    if (news[me === 0 ? 1 : 0]) play('message')
    setFresh((old) => [old[0] || news[0], old[1] || news[1]])
    const timers = now.flatMap((_, player) =>
      news[player as PlayerIndex]
        ? [setTimeout(() => setFresh((old) => (player === 0 ? [false, old[1]] : [old[0], false])), SHOWN_MS)]
        : [],
    )
    // Not cleared when the other player says something meanwhile; each has its own time.
    void timers
  }, [one, two, me])
  return fresh
}

/** Lets the player say something to the opponent. */
export function Say({ onSay }: { onSay: (message: Message) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button chip" onClick={() => setOpen(true)}>
        <Icon>💬</Icon> {text.say}
      </button>
      {open && (
        <Dialog title={text.sayTitle} onClose={() => setOpen(false)}>
          <div className="messages">
            {MESSAGES.map((message) => (
              <button
                key={message}
                className="button"
                onClick={() => {
                  setOpen(false)
                  onSay(message)
                }}
              >
                <span aria-hidden>{text.messages[message][0]}</span> {text.messages[message][1]}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
