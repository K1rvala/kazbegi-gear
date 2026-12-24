import { Icon } from './Icon.tsx'
import { text } from './text.ts'

/** Back to the menu. */
export const Home = () => (
  <a className="button chip" href="#">
    <Icon>🏠</Icon> {text.home}
  </a>
)
