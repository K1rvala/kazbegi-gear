/** A player's first letter, on a given colour or on one that stays with the name. */
export function Avatar({ name, colour }: { name: string; colour?: number }) {
  colour ??= [...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 997, 7) % 4
  return (
    <span className={`avatar avatar-${colour}`} aria-hidden>
      {[...name][0]}
    </span>
  )
}
