import { isPicture, PICTURES } from '../online/pictures.ts'

interface Props {
  name: string
  picture?: string | null | undefined
  /** Otherwise one that stays with the name. */
  colour?: number
}

/** A player's picture, or else the first letter of the name. */
export function Avatar({ name, picture, colour }: Props) {
  colour ??= [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 997, 7) % 4
  const chosen = isPicture(picture)
  return (
    <span className={`avatar avatar-${colour} ${chosen ? 'chosen' : ''}`} aria-hidden>
      {chosen ? PICTURES[picture] : [...name][0]}
    </span>
  )
}
