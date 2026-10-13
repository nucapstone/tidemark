import { FONTS, MATH }                                             from '../identity/faces.ts'
import { PALETTE, type Pair, type PaletteName, ROLES, SHOWN, type Scheme, swatch } from '../palette.ts'
import * as svg                                                    from '../svg.ts'
import { HALF }                                                     from './schemas.ts'

/**
 * A drawing before its root is written, which a page and a committed file each
 * write their own.
 */
export interface Drawing {
  box   : svg.Box
  label : string
  marks : readonly string[]
}

export type Focus = (typeof FOCUSES)[number]

export type Length = keyof typeof LENGTHS

export type Mark = keyof typeof MARKS

export type Slot = (typeof SLOTS)[number]

/**
 * The CSS a rule sets, under the camel-case names the DOM gives each property.
 */
type Style = Readonly<Partial<Record<Extract<keyof CSSStyleDeclaration, string>, number | string>>>

const CAPPED         = { strokeLinecap: 'round' } as const satisfies Style
export const FOCUSES = ['gauge', 'satellite', 'height', 'water'] as const
/**
 * A mark filled from a gradient, which takes its fill from the attribute the
 * drawing writes on it, since a rule naming the gradient would reach past a
 * scoped id to the first drawing on the page.
 */
const GRADED = { stroke: 'none' } as const satisfies Style
/**
 * The id of each gradient a mark fills from, which the drawing carrying it
 * writes beside the mark, so a drawing whose ids are scoped fills from its own.
 */
export const GRADIENTS = { beam: 'tr-beam', cone: 'tr-cone', depth: 'tr-depth' } as const
/**
 * The slot each length of `z = h + d` is painted in, its line, its heads, and
 * its drawn letter alike.
 */
export const LENGTHS = { d: 'stand', h: 'accent', z: 'solve' } as const satisfies Record<string, Slot>
/**
 * Each mark's paint, built from `outline` and `solid` so a mark states only
 * where it departs from a plain stroke or a plain fill.
 */
const MARKS = {
  anchor          : outline('stand', 1.75, CAPPED),
  arrow           : solid('deep'),
  'arrow-unknown' : solid('solve'),
  band            : outline('solve', 1, { fill: tinted('solve', 24) }),
  bead            : solid('pulse'),
  'beam-stop'     : { stopColor: token('accent') },
  bench           : outline('sand', 1.6, { fill: token('ground'), strokeLinejoin: 'round' }),
  'bench-line'    : outline('sand', 0.9, { strokeDasharray: '2 3' }),
  built           : outline('ink', 3, CAPPED),
  coast           : outline('sand', 0.75, { strokeOpacity: 0.8, vectorEffect: 'non-scaling-stroke' }),
  cone            : GRADED,
  'cone-stop'     : { stopColor: token('stand') },
  craft           : outline('ink', 1.25, { fill: token('ground'), strokeLinejoin: 'round' }),
  datum           : outline('sand', 1.25, { strokeDasharray: '8 5' }),
  depth           : GRADED,
  disc            : outline('deep', 1.25, { fill: token('ground') }),
  dotted          : outline('deep', 1.5, { ...CAPPED, strokeDasharray: '1.5 3.5' }),
  edge            : outline('accent', 2.25),
  footprint       : outline('accent', 4, { strokeOpacity: 0.5 }),
  gap             : outline('faint', 1.2, { strokeDasharray: '2 2.5', vectorEffect: 'non-scaling-stroke' }),
  'gauge-anchor'  : solid('stand', { stroke: token('stand') }),
  'gauge-retired' : solid('ground', { stroke: token('faint') }),
  'gauge-target'  : solid('ground', { stroke: token('stand') }),
  glow            : outline('accent', 9, { strokeOpacity: 0.26 }),
  ground          : outline('ink', 1.25, CAPPED),
  half            : solid('accent', { fillOpacity: HALF }),
  halo            : solid('ground'),
  key             : { overflow: 'visible', verticalAlign: 'middle' },
  known           : outline('deep', 1.5),
  land            : { fill: tinted('shore', 38), stroke: 'none' },
  'land-wash'     : solid('shore', { fillOpacity: 0.17 }),
  lead            : outline('ink', 1, { strokeOpacity: 0.85 }),
  'lead-edge'     : outline('faint', 2, { strokeOpacity: 0.2 }),
  leader          : outline('deep', 0.75, { strokeOpacity: 0.75 }),
  leg             : outline('leg', 2, { strokeLinecap: 'butt' }),
  paper           : outline('faint', 1, { fill: token('ground'), vectorEffect: 'non-scaling-stroke' }),
  'pass-ring'     : outline('accent', 1.15, { vectorEffect: 'non-scaling-stroke' }),
  pin             : outline('leg', 1, { fill: token('accent') }),
  rail            : outline('faint', 1),
  reach           : { fill: 'transparent', stroke: 'none' },
  ring            : outline('pulse', 1.5),
  sea             : solid('trace', { fillOpacity: 0.08 }),
  sensor          : solid('stand'),
  serif           : { fill: token('ink'), font: `italic 21px ${MATH}, ${FONTS.serif}`, textAnchor: 'middle' },
  shade           : outline('faint', 3.25, { strokeLinecap: 'butt', strokeOpacity: 0.3 }),
  swath           : GRADED,
  target          : outline('accent', 1.75, { fill: token('ground') }),
  tick            : outline('sand', 0.75),
  'tick-mid'      : outline('sand', 1),
  'tick-top'      : outline('sand', 1),
  trace           : outline('trace', 2.5, { ...CAPPED, strokeLinejoin: 'round' }),
  track           : outline('ink', 0.75, { strokeDasharray: '2 7', strokeOpacity: 0.28 }),
  unknown         : outline('solve', 1.5, { strokeDasharray: '5 4' }),
  'wash-stop'     : { stopColor: token('trace') },
  witness         : outline('deep', 0.75, { strokeOpacity: 0.6 })
} as const satisfies Record<string, Style>
/**
 * What each slot is painted in. A slot naming a palette color takes that
 * color's shown ramp step, which reads as a mark on each scheme's ground, and
 * every other slot takes a pair, either a role every surface shares or the
 * drawings' own for the hand-built ink, the leg a pin stands on, and the shore.
 */
export const PAINTED = {
  accent : 'apricot',
  deep   : ROLES.deep,
  faint  : 'muted',
  ground : ROLES.raised,
  ink    : { dark: 'ground', light: 'grid' },
  leg    : { dark: 'ground', light: 'ground-lift' },
  pulse  : 'seacaller',
  sand   : 'cashmere',
  shore  : { dark: 'cashmere', light: 'cashmere' },
  solve  : 'ube',
  stand  : 'celadon',
  trace  : 'toronto'
} as const satisfies Record<Slot, Pair | keyof typeof SHOWN>
/**
 * The palette color each scheme gives each slot.
 */
export const PAINTS = schemes(PAINTED)
/**
 * The class a drawing carries where a page embeds it, which
 * `theme/styles/page.css` sizes to the width of the page's text column.
 */
export const PLATE_MARK = 'tr-plate'
export const SLOTS      = [
  'accent', 'deep', 'faint', 'ground', 'ink', 'leg', 'pulse', 'sand', 'shore', 'solve', 'stand', 'trace'
] as const

const declarations = (style: Style): string => Object.entries(style)
  .map(([name, value]) => `${name.replaceAll(/[A-Z]/gu, upper => `-${upper.toLowerCase()}`)}: ${value}`)
  .join('; ')

const oneOf = (...marks: Mark[]): string => `:is(${marks.map(mark => `.${of(mark)}`).join(', ')})`

/**
 * A stroke with no fill, which most marks are.
 */
function outline(slot: Slot, width: number, extras: Style = {}): Style {
  return { fill: 'none', stroke: token(slot), strokeWidth: width, ...extras }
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
function papered({ box, label, marks }: Drawing, root: svg.Attributes, head: readonly string[] = []): string {
  const mark  = of('paper')
  const [left, top, across, down] = box
  const named = { 'aria-label': label, class: 'tr', role: 'img', ...root }
  const shape = { height: down - 1, rx: 6, width: across - 1, x: left + 0.5, y: top + 0.5 }
  const laid  = [
    ...head,
    svg.el('rect', { class: mark, ...shape }),
    svg.el('clipPath', { id: mark }, [svg.el('rect', shape)]),
    svg.el('g', { 'clip-path': `url(#${mark})` }, [`\n${marks.join('\n')}\n`])
  ]
  return `${svg.root(box, named, [`\n${laid.join('\n')}\n`])}\n`
}

function property(slot: Slot): string {
  return `--tr-${slot}`
}

/**
 * The one rule set every drawing is painted by, reading each slot as a custom
 * property, so a scheme is changed by redefining the slots alone.
 */
function rules(): string {
  const structure: [string, Style][] = [
    ...Object.entries(LENGTHS).flatMap(([length, slot]) => [
      [`-tone-${length}`, { color: token(slot) }],
      [`-tone-${length} ${oneOf('dotted', 'known', 'witness')}`, { stroke: token(slot) }],
      [`-tone-${length} ${oneOf('arrow', 'serif')}`, { fill: token(slot) }]
    ] as [string, Style][]),
    ['-pip text', { fill: token('deep'), font: `600 11.5px ${FONTS.mono}`, textAnchor: 'middle' }],
    ['-focus [data-role]', { opacity: 0.22 }],
    [`-focus .${of('land')}`, { opacity: 0.4 }],
    ['-focus *', { vectorEffect: 'non-scaling-stroke' }],
    ...[...FOCUSES.map(focus => [focus, focus]), ['gauge', 'sensor'], ['height', 'sensor']]
      .map(([focus, role]) => [`-focus-${focus} [data-role="${role}"]`, { opacity: 1 }] as [string, Style])
  ]
  const marks = Object.entries(MARKS).map(([mark, style]) => [`-${mark}`, style] as [string, Style])
  return [...marks, ...structure]
    .map(([suffix, style]) => `.tr${suffix} { ${declarations(style)}; }`)
    .join('\n')
}

function solid(slot: Slot, extras: Style = {}): Style {
  return { fill: token(slot), stroke: 'none', ...extras }
}

/**
 * A slot's color laid over the paper at `share` percent, for a mark that reads
 * as a wash of it.
 */
function tinted(slot: Slot, share: number): string {
  return `color-mix(in oklch, ${token(slot)} ${share}%, ${token('ground')})`
}

/**
 * Splits a table of what paints each slot into the palette name each scheme
 * gives each slot, where a slot that names a color alone takes that color's
 * shown ramp step.
 */
function schemes(painted: typeof PAINTED): Record<Scheme, Record<Slot, PaletteName>> {
  const pairs = Object.entries(painted)
    .map(([slot, paint]) => [slot, typeof paint === 'string' ? SHOWN[paint] : paint] as const)
  const pick  = (scheme: Scheme) =>
    Object.fromEntries(pairs.map(([slot, pair]) => [slot, pair[scheme]])) as Record<Slot, PaletteName>
  return { dark: pick('dark'), light: pick('light') }
}

/**
 * The slots of one scheme as custom properties.
 *
 * Args:
 *   scheme : Which scheme's palette names to set.
 *   color  : How a palette name is written, as its hex where the drawing stands
 *     alone and as the site's own palette property inside a page.
 */
function tokens(scheme: Scheme, color: (name: PaletteName) => string): string {
  return SLOTS.map(slot => `${property(slot)}: ${color(PAINTS[scheme][slot])};`).join(' ')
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
 * A drawing as the file `mise draw` commits. A browser reads this file
 * inside an `<img>` element as a document of its own, which cannot reach the
 * site's stylesheet, so the file carries its own paper, the slots for both
 * color schemes as hexes, and the one rule set that reads them.
 */
export function standalone(drawing: Drawing): string {
  const [, , across, down] = drawing.box
  const sheet              = [
    `.tr { ${tokens('light', name => PALETTE[name])} }`,
    `@media (prefers-color-scheme: dark) { .tr { ${tokens('dark', name => PALETTE[name])} } }`,
    rules()
  ].join('\n')
  return papered(drawing, { height: down, width: across }, [svg.el('style', {}, [`\n${sheet}\n`])])
}

/**
 * The rules the site serves, where each slot points at the palette property the
 * site already declares and the theme's dark class points it at another, so one
 * rule set paints both schemes. It also declares the drawings' font stacks as
 * `--tm-font-*`, which the theme's own faces fall back on.
 */
export function themedCss(): string {
  const fonts = Object.entries(FONTS)
    .map(([name, stack]) => `--tm-font-${name}: ${stack};`)
    .join(' ')
  return [
    `:root { ${fonts} }`,
    `.tr { ${tokens('light', swatch)} }`,
    `.dark .tr { ${tokens('dark', swatch)} }`,
    rules()
  ].join('\n')
}

export function token(slot: Slot): string {
  return `var(${property(slot)})`
}

export const tone = (length: Length): string => `tr-tone-${length}`
