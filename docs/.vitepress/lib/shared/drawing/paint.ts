import * as svg from '@tidemark/kit/drawing'
import values from '@tidemark/kit/paged.json' with { type: 'json' }

import { declared } from '../identity/declared.ts'
import type { Pair, PaletteName, Scheme } from '../identity/palette.ts'
import { ROLES, SHOWN } from '../identity/roles.ts'

/**
 * A drawing before its root is written, which a page and a committed file each
 * write their own.
 */
export interface Drawing {
  box: svg.Box
  label: string
  marks: readonly string[]
}

export type Focus = (typeof FOCUSES)[number]

export type Length = keyof typeof LENGTHS

export type Mark = (typeof MARKS)[number]

export type Mix = keyof typeof MIXES

/**
 * A slot's color under one scheme where no one palette color holds it, `share`
 * percent of `color` mixed in oklab into `into`, or left translucent over what
 * lies beneath it where it names nothing to mix into.
 */
export interface Mixed {
  color: PaletteName
  into?: PaletteName
  share: number
}

export type Slot = (typeof SLOTS)[number]

export const FOCUSES = ['gauge', 'satellite', 'height', 'water'] as const
/**
 * The id of each gradient a mark fills from, which the drawing carrying it
 * writes beside the mark, so a drawing whose ids are scoped fills from its own.
 */
export const GRADIENTS = { beam: 'tr-beam', cone: 'tr-cone', depth: 'tr-depth' } as const
/**
 * The slot each length of `h + d = z` is painted in, its line, its heads, and
 * its drawn letter alike.
 */
export const LENGTHS = { d: 'stand', h: 'accent', z: 'solve' } as const satisfies Record<string, Slot>
/**
 * Every mark a drawing sets, each painted by the utility of its own name in
 * `theme/tailwind/paint.css`, from which the drawings' sheet is built.
 */
export const MARKS = [
  'anchor',
  'arrow',
  'arrow-unknown',
  'band',
  'bead',
  'beam-stop',
  'built',
  'clone-band',
  'clone-fold',
  'clone-paper',
  'clone-rule',
  'clone-sheet',
  'coast',
  'coast-land',
  'coast-sea',
  'cone',
  'cone-stop',
  'craft',
  'cycle-arrow',
  'cycle-axis',
  'cycle-burst',
  'cycle-cell',
  'cycle-craft',
  'cycle-day',
  'cycle-edge',
  'cycle-flare',
  'cycle-flare-core',
  'cycle-flare-spike',
  'cycle-flare-thread',
  'cycle-fresh',
  'cycle-glow',
  'cycle-held',
  'cycle-key-line',
  'cycle-notch',
  'cycle-number',
  'cycle-pin',
  'cycle-rail',
  'cycle-reach',
  'cycle-seat',
  'cycle-stem',
  'cycle-sky',
  'cycle-star',
  'cycle-star-cool',
  'cycle-star-warm',
  'cycle-swath',
  'cycle-tick',
  'cycle-trace',
  'cycle-trace-north',
  'cycle-trace-south',
  'cycle-wash',
  'dag',
  'dag-box',
  'dag-card',
  'dag-edge',
  'dag-feed',
  'dag-fetch',
  'dag-flow',
  'dag-label',
  'dag-name',
  'dag-reach',
  'dag-ring',
  'dag-runs',
  'dag-says',
  'dag-setting',
  'dag-sign',
  'dag-sill',
  'dag-split',
  'dag-step',
  'dag-tint',
  'dag-toggle',
  'dag-waterline',
  'dag-words',
  'datum',
  'depth',
  'disc',
  'disk',
  'disk-address',
  'disk-bob',
  'disk-cross',
  'disk-dot',
  'disk-face',
  'disk-frame',
  'disk-glide',
  'disk-glyph',
  'disk-grow',
  'disk-inner',
  'disk-leg',
  'disk-link',
  'disk-links',
  'disk-lip',
  'disk-login',
  'disk-mark',
  'disk-name',
  'disk-paper',
  'disk-plate',
  'disk-plumb',
  'disk-reach',
  'disk-reading',
  'disk-rim',
  'disk-rule',
  'disk-said',
  'dotted',
  'edge',
  'footprint',
  'gap',
  'gauge',
  'gauge-anchor',
  'gauge-retired',
  'gauge-target',
  'glow',
  'ground',
  'half',
  'halo',
  'here',
  'here-dot',
  'joined-arrow',
  'joined-beam',
  'joined-craft',
  'joined-loop',
  'joined-strip',
  'joined-wing',
  'key',
  'known',
  'land',
  'land-wash',
  'lantern',
  'lantern-face',
  'lantern-stem',
  'lanterns',
  'leader',
  'leg',
  'miss',
  'numeral',
  'orbit-band',
  'orbit-swath',
  'pair-cell',
  'pair-edge',
  'paper',
  'pass-ring',
  'pin',
  'pulse',
  'rail',
  'reach',
  'ring',
  'sea',
  'seat',
  'sensor',
  'serif',
  'shade',
  'shore',
  'station',
  'steps-seam',
  'swath',
  'target',
  'terrain',
  'terrain-land',
  'terrain-land-step',
  'terrain-sea',
  'terrain-sea-step',
  'tick',
  'tick-mid',
  'tick-top',
  'trace',
  'track',
  'turned',
  'unknown',
  'wash-stop',
  'witness'
] as const
/**
 * Each slot no one palette color holds, under each scheme: the sea and the land
 * of a terrain in close tints of one hue, and the translucent tint each step of
 * its depth lays over the sea.
 */
export const MIXES = {
  land: {
    dark: { color: 'toronto-night', into: 'toronto-deep', share: 60 },
    light: { color: 'toronto-pale', into: 'ground-lift', share: 14 }
  },
  sea: {
    dark: { color: 'toronto-night', into: 'dark-sink', share: 72 },
    light: { color: 'toronto-pale', into: 'ground', share: 55 }
  },
  sink: {
    dark: { color: 'dark-sink', share: 20 },
    light: { color: 'toronto-deep', share: 8 }
  }
} as const satisfies Record<string, Record<Scheme, Mixed>>
/**
 * What each slot is painted in. A slot naming a palette color takes that
 * color's shown ramp step, which reads as a mark on each scheme's ground, and
 * every other slot takes a pair, either a role every surface shares or the
 * drawings' own for the hand-built ink, the leg a pin stands on, the shore,
 * and the flame inside a jack-o'-lantern.
 */
export const PAINTED = {
  accent: 'apricot',
  deep: ROLES.deep,
  faint: 'muted',
  flame: { dark: 'eureka', light: 'eureka' },
  ground: ROLES.raised,
  ink: { dark: 'ground', light: 'grid' },
  lantern: 'october',
  leg: { dark: 'ground', light: 'ground-lift' },
  pulse: 'seacaller',
  sand: 'cashmere',
  shore: { dark: 'cashmere', light: 'cashmere' },
  solve: 'ube',
  stand: 'celadon',
  trace: 'toronto'
} as const satisfies Record<Slot, Pair | keyof typeof SHOWN>
/**
 * The palette color each scheme gives each slot.
 */
export const PAINTS = schemes(PAINTED)
/**
 * The class a drawing carries where a page embeds it, which
 * `theme/styles/doc/prose.css` sizes to the width of the page's text column.
 */
export const PLATE_MARK = 'tr-plate'
export const SLOTS = [
  'accent',
  'deep',
  'faint',
  'flame',
  'ground',
  'ink',
  'lantern',
  'leg',
  'pulse',
  'sand',
  'shore',
  'solve',
  'stand',
  'trace'
] as const

/**
 * Splits a table of what paints each slot into the palette name each scheme
 * gives each slot, where a slot that names a color alone takes that color's
 * shown ramp step.
 */
function schemes(painted: typeof PAINTED): Record<Scheme, Record<Slot, PaletteName>> {
  const pairs = Object.entries(painted).map(
    ([slot, paint]) => [slot, typeof paint === 'string' ? SHOWN[paint] : paint] as const
  )
  const pick = (scheme: Scheme) =>
    Object.fromEntries(pairs.map(([slot, pair]) => [slot, pair[scheme]])) as Record<Slot, PaletteName>
  return { dark: pick('dark'), light: pick('light') }
}

/**
 * A drawing as the page itself carries it, painted by the sheet the site
 * serves, so it follows the site's own light and dark toggle.
 *
 * Args:
 *   drawing : The drawing to set inside the page.
 *   label   : What the page says the drawing shows, which a reader hears in
 *     place of it. Where the page supplies none, the drawing keeps its own.
 */
export const embedded = (drawing: Drawing, label: string): string =>
  papered(drawing, { 'aria-label': label || drawing.label, class: `${PLATE_MARK} tr` })

/**
 * The fill a mark takes from one of the gradients, written on the mark itself.
 */
export const filled = (gradient: keyof typeof GRADIENTS): string => `url(#${GRADIENTS[gradient]})`

export const of = (mark: Mark): string => `tr-${mark}`

/**
 * Writes `shown` of a mark to `places` decimal places, as the declared step
 * holding that share where the scale has one and as the number where it has
 * none.
 */
export function opacityOf(shown: number, places = 2): string {
  const written = svg.fixed(shown, places)
  const step = Math.round(Number(written) * 100)
  return values.opacities.includes(step) ? declared(`opacity-${step}`) : written
}

/**
 * A drawing laid on its own paper and trimmed to it, under the one root its box
 * is written into. The paper is inset by half the stroke it carries, so that
 * stroke falls inside the box rather than across its edge.
 *
 * Args:
 *   root : What the root carries beyond the drawing's label and its role.
 *   head : What the root holds ahead of the paper.
 */
export function papered({ box, label, marks }: Drawing, root: svg.Attributes, head: readonly string[] = []): string {
  const mark = of('paper')
  const [left, top, across, down] = box
  const named = { 'aria-label': label, class: 'tr', role: 'img', ...root }
  const shape = { height: down - 1, rx: 6, width: across - 1, x: left + 0.5, y: top + 0.5 }
  const laid = [
    ...head,
    svg.el('rect', { class: mark, ...shape }),
    svg.el('clipPath', { id: mark }, [svg.el('rect', shape)]),
    svg.el('g', { 'clip-path': `url(#${mark})` }, [`\n${marks.join('\n')}\n`])
  ]
  return `${svg.root(box, named, [`\n${laid.join('\n')}\n`])}\n`
}

/**
 * The custom property a drawing reads the color of `slot` from.
 */
export const slotted = (slot: Mix | Slot): string => `--tr-${slot}`

export function token(slot: Mix | Slot): string {
  return `var(${slotted(slot)})`
}

export const tone = (length: Length): string => `tr-tone-${length}`
