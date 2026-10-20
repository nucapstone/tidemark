import { clamp } from './svg.ts'

/**
 * The site's glide, as the four points of its cubic Bézier, which a sheet
 * reads as `--tm-glide` and a count that glides reads whole.
 */
export const CURVE: [number, number, number, number] = [0.32, 0.72, 0, 1]
/**
 * The curve written as the timing function the sheets and the Web Animations
 * API read.
 */
export const EASED = `cubic-bezier(${CURVE.join(', ')})`
/**
 * How long each kind of motion on the site runs, in milliseconds. A citation
 * mark or a gauge's seat takes its color under the pointer over `hover`. A
 * panel, a step of the analysis graph, a card's edge, or a mark or a tile the
 * splash strip's key dims fades over `fade`,
 * while a card, a gauge, or a key's name moves or grows into place over
 * `move`, and a value a widget shows, such as a meter's fill and the ratio it
 * reads, glides to its new place over `settle`. On the orbit a missing address
 * shows, a reading's ring spreads from its station over `pulse`, and the miss
 * draws in on the mark over `miss`. Where a widget trades one
 * layer for another, the old one fades over `fade` while the new one fades in
 * over `enter`, starting `lag` later, so the old words clear before the new
 * ones settle. Water rises through a key panel over `fill`, uncovering the
 * words beneath it, the dashes along a lit path of the analysis graph
 * travel the path once every `travel`, over and over, and the ring map zooms
 * in on a picked gauge and back out to the whole network over `zoom`. On the
 * analysis graph's command line, a step's name types in a letter every `type`,
 * a name the graph does not declare shakes over `shake`, and each step a run
 * reaches computes over `compute`, while a ring runs once round its box.
 */
export const DURATIONS = {
  compute : 720,
  enter   : 300,
  fade    : 200,
  fill    : 700,
  hover   : 150,
  lag     : 60,
  miss    : 1300,
  move    : 180,
  pulse   : 1100,
  settle  : 480,
  shake   : 320,
  travel  : 900,
  type    : 28,
  zoom    : 680
} as const
/**
 * How long the site waits before it acts, in milliseconds, which a reader's
 * wish for less motion leaves whole, since a wait moves nothing. A key panel
 * opens once the pointer has rested on its row for `key`, so a pointer
 * crossing the key opens nothing, and a glossary card or a gauge's card
 * stays up for `glossary` or `station` once the reader leaves it, so a pointer
 * crossing the gap onto the card keeps it open. An entry of a key set out in
 * tiles stays lit for `tile` once the pointer leaves it, so a pointer crossing
 * the gap onto the next tile never lights the whole drawing between them. A
 * step's card on the analysis graph stays up for `step` once the reader leaves
 * it, and a run on that graph holds its last step for `run` before the graph
 * comes back to rest. A place, a step, or a column a reader points at in one of
 * the data pages' widgets stays shown for `reach` once the pointer leaves it,
 * so a pointer crossing the gap onto the next never flips the widget back. A
 * rung of First Soundings that a pointer crosses on its way to the window
 * beside the staff raises the water only once the pointer has rested on it for
 * `aim`, so a sweep across the rungs toward the window leaves the lit one lit.
 */
export const PAUSES    = {
  aim: 450, glossary: 250, key: 150, reach: 160, run: 1800, station: 200, step: 200, tile: 90
} as const

/**
 * How far a motion easing out along the fourth power has come a share `u` of
 * the way through, so it sets off fast and lands softly.
 */
export const easeOut = (u: number): number => 1 - (1 - clamp(u)) ** 4

/**
 * How far a motion easing in and out has come a share `u` of the way through,
 * along the smoothstep curve.
 */
export const smoothstep = (u: number): number => clamp(u) ** 2 * (3 - 2 * clamp(u))

/**
 * Writes the curve onto the root as `--tm-glide`, each duration as
 * `--tm-time-<name>`, and each pause as `--tm-pause-<name>`. A reader who
 * prefers reduced motion takes every duration as one millisecond, so each
 * transition a sheet times from here lands at once whatever selector sets it,
 * while every pause holds.
 */
export function timingCss(): string {
  const durations = Object.entries(DURATIONS)
  const glide     = `  --tm-glide: ${EASED};`
  const timed     = durations.map(([name, ms]) => `  --tm-time-${name}: ${ms}ms;`)
  const paused    = Object.entries(PAUSES).map(([name, ms]) => `  --tm-pause-${name}: ${ms}ms;`)
  const reduced   = durations.map(([name]) => `    --tm-time-${name}: 1ms;`)
  return `:root {\n${[glide, ...timed, ...paused].join('\n')}\n}\n\n`
       + `@media (prefers-reduced-motion: reduce) {\n  :root {\n${reduced.join('\n')}\n  }\n}\n`
}
