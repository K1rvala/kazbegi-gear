import { loadMuted, saveMuted } from './storage.ts'

/** [pitch in Hz, start and length in seconds, loudness] */
type Note = readonly [pitch: number, start: number, length: number, loudness: number]

const SOUNDS = {
  /** A tile on wood. */
  place: [[420, 0, 0.05, 0.25], [190, 0, 0.09, 0.3]],
  /** The opponent has moved. */
  move: [[523, 0, 0.12, 0.16], [784, 0.1, 0.2, 0.16]],
  message: [[880, 0, 0.09, 0.12], [1175, 0.08, 0.14, 0.12]],
  win: [[523, 0, 0.16, 0.18], [659, 0.13, 0.16, 0.18], [784, 0.26, 0.16, 0.18], [1047, 0.39, 0.6, 0.2], [784, 0.39, 0.6, 0.1]],
  lose: [[392, 0, 0.25, 0.14], [330, 0.2, 0.25, 0.14], [262, 0.4, 0.5, 0.14]],
} satisfies Record<string, readonly Note[]>
export type Sound = keyof typeof SOUNDS

let muted = loadMuted()
export const isMuted = () => muted
export function setMuted(value: boolean) {
  muted = value
  saveMuted(value)
}

let context: AudioContext | undefined
// Browsers keep a page silent until the player has done something, which on a phone counts
// only once the finger is lifted.
for (const event of ['pointerup', 'click', 'keydown']) {
  addEventListener(event, () => {
    if (!('AudioContext' in window)) return
    context ??= new AudioContext()
    // An iPhone also interrupts it, for example during a call.
    if (context.state !== 'running') context.resume().catch(() => {})
  })
}

/** Plays a sound, made on the spot, so that there is nothing to download. */
export function play(sound: Sound) {
  if (muted || context?.state !== 'running') return
  const { currentTime, destination } = context
  for (const [pitch, start, length, loudness] of SOUNDS[sound]) {
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.type = 'triangle'
    tone.frequency.value = pitch
    const from = currentTime + start
    volume.gain.setValueAtTime(0, from)
    volume.gain.linearRampToValueAtTime(loudness, from + 0.008)
    volume.gain.exponentialRampToValueAtTime(0.0001, from + length)
    tone.connect(volume).connect(destination)
    tone.start(from)
    tone.stop(from + length)
  }
}
