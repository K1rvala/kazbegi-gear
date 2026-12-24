/** Pictures that players can choose for themselves. The server takes no other. */
export const PICTURES = {
  fox: '🦊', bear: '🐻', wolf: '🐺', lion: '🦁', tiger: '🐯', eagle: '🦅',
  owl: '🦉', cat: '🐱', dog: '🐶', panda: '🐼', frog: '🐸', turtle: '🐢',
  butterfly: '🦋', unicorn: '🦄', dragon: '🐲', octopus: '🐙', grapes: '🍇', wine: '🍷',
  khinkali: '🥟', mountain: '🏔️', sun: '🌞', moon: '🌙', star: '⭐', crown: '👑',
} as const
export type Picture = keyof typeof PICTURES
export const isPicture = (value: unknown): value is Picture =>
  typeof value === 'string' && Object.hasOwn(PICTURES, value)
