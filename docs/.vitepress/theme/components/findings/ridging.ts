import { STATES, type State } from '../../../lib/shared/findings/ridges.ts'

/**
 * The ink and the quiet gray the ridges' words and marks are set in.
 */
export const INK   = 'var(--tm-ink)'
export const QUIET = 'var(--tm-quiet)'

/**
 * The gray every gauge's own tick and unmarked bar draws in, and the sand
 * the land of the small map takes.
 */
export const GRAY = 'var(--tm-muted-shown)'
export const SAND = 'var(--tm-cashmere-shown)'

/**
 * The hue each kind of gauge's ridge takes.
 */
export const HUES = { anchor: 'var(--tm-toronto-shown)', target: 'var(--tm-ube-shown)' } as const

/**
 * A pale `share` percent of `hue` laid on the card's own surface, drawn
 * opaque.
 */
export const tint = (hue: string, share: number): string => `color-mix(in srgb, ${hue} ${share}%, var(--tm-raised))`

/**
 * The gray a bar is drawn in, a quarter of the way toward the ink so it
 * stands off its track in both schemes, and the pale track of a bar that
 * says nothing about its state.
 */
export const STEEL   = `color-mix(in oklab, ${GRAY} 75%, ${INK})`
export const NEUTRAL = tint(GRAY, 22)

/**
 * A track a step toward the gray, so it shows on the tint of the bar the key
 * sits on.
 */
export const deeper = (track: string): string => `color-mix(in oklab, ${track} 55%, ${GRAY})`

/**
 * The paint a bar takes for a state: gray within the goal, else the state's
 * own hue.
 */
export const paintOf = (state: State): string =>
  state === STATES[0] ? STEEL : `var(--tm-${state.hue}-shown)`

/**
 * The pale track behind a bar of a state, the gray for the first and the
 * state's own hue washed out for the rest.
 */
export const trackOf = (state: State): string =>
  state === STATES[0] ? NEUTRAL : tint(`var(--tm-${state.hue}-shown)`, 30)
