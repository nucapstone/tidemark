import { PALETTE, type PaletteName, swatch } from './palette.ts'
import * as svg                              from './svg.ts'

const CAPPED = { strokeLinecap: 'round' } as const satisfies Style
export const FOCUSES = ['gauge', 'satellite', 'height', 'water'] as const
const FONTS = {
  mono  : 'ui-monospace, SFMono-Regular, Menlo, monospace',
  serif : 'Georgia, "Times New Roman", serif'
} as const
/**
 * Each mark's paint, built from `outline` and `solid` so a mark states only
 * where it departs from a plain stroke or a plain fill.
 */
const MARKS = {
  anchor          : outline('stand', 1.75, CAPPED),
  arrow           : solid('deep'),
  'arrow-unknown' : solid('solve'),
  bead            : solid('pulse'),
  'beam-stop'     : { stopColor: token('accent') },
  built           : outline('ink', 3, CAPPED),
  cone            : { fill: 'url(#tr-cone)', stroke: 'none' },
  'cone-stop'     : { stopColor: token('stand') },
  craft           : outline('ink', 1.25, { fill: token('ground'), strokeLinejoin: 'round' }),
  datum           : outline('sand', 1.25, { strokeDasharray: '8 5' }),
  disc            : outline('deep', 1.25, { fill: token('ground') }),
  dotted          : outline('deep', 1.5, { ...CAPPED, strokeDasharray: '1.5 3.5' }),
  edge            : outline('accent', 2.25),
  footprint       : outline('accent', 4, { strokeOpacity: 0.5 }),
  glow            : outline('accent', 9, { strokeOpacity: 0.26 }),
  ground          : outline('ink', 1.25, CAPPED),
  halo            : outline('ink', 1.5),
  key             : { overflow: 'visible', verticalAlign: 'middle' },
  known           : outline('deep', 1.5),
  land            : {
    fill   : `color-mix(in oklch, ${token('shore')} 38%, ${token('ground')})`,
    stroke : 'none'
  },
  leader          : outline('deep', 0.75, { strokeOpacity: 0.75 }),
  leg             : outline('leg', 2, { strokeLinecap: 'butt' }),
  paper           : outline('faint', 1, { fill: token('ground'), vectorEffect: 'non-scaling-stroke' }),
  pin             : outline('leg', 1, { fill: token('accent') }),
  rail            : outline('faint', 1),
  reach           : { fill: 'transparent', stroke: 'none' },
  sea             : solid('trace', { fillOpacity: 0.08 }),
  sensor          : solid('stand'),
  serif           : { fill: token('ink'), font: `italic 19px ${FONTS.serif}`, textAnchor: 'middle' },
  shade           : outline('faint', 3.25, { strokeLinecap: 'butt', strokeOpacity: 0.3 }),
  swath           : { fill: 'url(#tr-beam)', stroke: 'none' },
  target          : outline('accent', 1.75, { fill: token('ground') }),
  tick            : outline('sand', 0.75),
  'tick-mid'      : outline('sand', 1),
  'tick-top'      : outline('sand', 1),
  track           : outline('ink', 0.75, { strokeDasharray: '2 7', strokeOpacity: 0.28 }),
  trace           : outline('trace', 2.5, { ...CAPPED, strokeLinejoin: 'round' }),
  unknown         : outline('solve', 1.5, { strokeDasharray: '5 4' }),
  'wash-stop'     : { stopColor: token('trace') },
  witness         : outline('deep', 0.75, { strokeOpacity: 0.6 })
} as const satisfies Record<string, Style>
export const PAINTS: Record<'dark' | 'light', Record<Slot, PaletteName>> = {
  dark  : {
    accent : 'apricot',
    deep   : 'toronto-pale',
    faint  : 'muted',
    ground : 'dark-lift',
    ink    : 'ground',
    leg    : 'ground',
    pulse  : 'seacaller-lift',
    sand   : 'cashmere',
    shore  : 'cashmere',
    solve  : 'ube-lift',
    stand  : 'celadon',
    trace  : 'toronto-mid'
  },
  light : {
    accent : 'apricot-ink',
    deep   : 'toronto-deep',
    faint  : 'muted-ink',
    ground : 'ground-lift',
    ink    : 'grid',
    leg    : 'ground-lift',
    pulse  : 'seacaller',
    sand   : 'cashmere-ink',
    shore  : 'cashmere',
    solve  : 'ube-ink',
    stand  : 'celadon-ink',
    trace  : 'toronto-deep'
  }
}
/**
 * The class a drawing carries where a page embeds it, which
 * `theme/styles/page.css` sizes to the width of the page's text column.
 */
export const PLATE_MARK = 'tr-plate'
export const SLOTS = ['accent', 'deep', 'faint', 'ground', 'ink', 'leg', 'pulse',
  'sand', 'shore', 'solve', 'stand', 'trace'] as const

export type Focus = (typeof FOCUSES)[number]

export type Mark = keyof typeof MARKS

export type Swatch = 'above' | 'below' | 'pass' | 'place' | 'solve'

export type Slot = (typeof SLOTS)[number]

/** The CSS a rule sets, under the camel-case names the DOM gives each property. */
type Style = Readonly<Partial<Record<Extract<keyof CSSStyleDeclaration, string>, number | string>>>

const declarations = (style: Style): string => Object.entries(style)
  .map(([name, value]) => `${name.replaceAll(/[A-Z]/gu, upper => `-${upper.toLowerCase()}`)}: ${value}`)
  .join('; ')

/** A stroke with no fill, which most marks are. */
function outline(slot: Slot, width: number, extras: Style = {}): Style {
  return { fill: 'none', stroke: token(slot), strokeWidth: width, ...extras }
}

function property(slot: Slot): string {
  return `--tr-${slot}`
}

/**
 * The one rule set every drawing is painted by, reading each slot as a custom
 * property, so a scheme is changed by redefining the slots alone.
 */
function rules(): string {
  const toned = { gauge: token('stand'), satellite: token('accent') } as const

  const structure: [string, Style][] = [
    ...Object.entries(toned).flatMap(([tone, color]) => [
      [`-tone-${tone} :is(.tr-dotted, .tr-known, .tr-witness)`, { stroke: color }],
      [`-tone-${tone} .tr-arrow`, { fill: color }]
    ] as [string, Style][]),
    ['-pip text', { fill: token('deep'), font: `600 11.5px ${FONTS.mono}`, textAnchor: 'middle' }],
    ['-focus [data-role]', { opacity: 0.22 }],
    ['-focus .tr-land', { opacity: 0.4 }],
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
 * The slots of one scheme as custom properties.
 *
 * Args:
 *   scheme : Which scheme's palette names to set.
 *   color  : How a palette name is written, as its hex where the drawing
 *     stands alone and as the site's own palette property inside a page.
 */
function tokens(scheme: keyof typeof PAINTS, color: (name: PaletteName) => string): string {
  return SLOTS.map(slot => `${property(slot)}: ${color(PAINTS[scheme][slot])};`).join(' ')
}

/**
 * A drawing laid on its own paper and trimmed to it. The paper is inset by
 * half the stroke it carries, so that stroke falls inside the drawing's own
 * box rather than across its edge.
 *
 * Args:
 *   drawing : The marks the drawing carries, as its plate wrote them.
 *   head    : What the root carries ahead of the paper. A standalone file
 *     passes the sheet it paints itself from, and a drawing set inside a page
 *     passes nothing, since the site already serves that sheet.
 */
function papered(drawing: string, head = ''): string {
  const mark                      = of('paper')
  const [left, top, across, down] = svg.viewBox(drawing)
  const shape = { height: down - 1, rx: 6, width: across - 1, x: left + 0.5, y: top + 0.5 }
  const paper = svg.el('rect', { class: mark, ...shape })
  const trim  = svg.el('clipPath', { id: mark }, [svg.el('rect', shape)])
  return `${drawing
    .replace('>\n', `>\n${head}${paper}\n${trim}\n<g clip-path="url(#${mark})">\n`)
    .replace('</svg>', '</g>\n</svg>')}\n`
}

/**
 * A drawing as the page itself carries it, painted by the sheet the site
 * serves, so it follows the site's own light and dark toggle.
 *
 * Args:
 *   drawing : The marks the drawing carries, as its plate wrote them.
 *   label   : What the page says the drawing shows, which a reader hears in
 *     place of it. Where the page supplies none, the drawing keeps the label
 *     its own plate wrote.
 */
export function embedded(drawing: string, label: string): string {
  const marked = drawing.replace(/class="tr(?=[ "])/u, `class="${PLATE_MARK} tr`)
  return papered(label
    ? marked.replace(/aria-label="[^"]*"/u, `aria-label="${svg.escape(label)}"`)
    : marked)
}

const heads = (unknown: boolean): string[] =>
  ([[1, 1], [31, -1]] as const).map(([y, side]) => svg.el('path', {
    class : of(unknown ? 'arrow-unknown' : 'arrow'),
    d     : `M15 ${y} l-2.6 ${side * 9} h5.2 Z`
  }))

const called = (tone: string): string =>
  svg.el('g', { class: `tr-tone-${tone}` },
    [svg.el('line', { class: of('dotted'), x1: 15, x2: 15, y1: 8, y2: 24 }), ...heads(false)])

/**
 * The swatch a key sets beside its words, drawn from the very mark it names, so
 * a reader matches it against the drawing rather than against a shape built
 * again in CSS.
 */
export function key(mark: Swatch): string {
  const swatches: Record<Swatch, string> = {
    above : called('satellite'),
    below : called('gauge'),
    pass  : [
      svg.el('path', { class: of('track'), d: 'M15 3 V19' }),
      svg.el('path', { class: of('edge'), d: 'M2 22 H11' }),
      svg.el('path', { class: of('edge'), d: 'M19 22 H28' })
    ].join(''),
    place : [
      // The leg is near white, so the swatch carries the water it stands in or it reads as a gap.
      svg.el('rect', { class: of('sea'), height: 19, width: 30, x: 0, y: 9 }),
      svg.el('path', { class: of('datum'), d: 'M1 28 H29' }),
      svg.el('path', { class: of('shade'), d: 'M15 28 V9' }),
      svg.el('path', { class: of('leg'), d: 'M15 28 V9' }),
      svg.el('circle', { class: of('pin'), cx: 15, cy: 9, r: 3.4 })
    ].join(''),
    solve : [svg.el('line', { class: of('unknown'), x1: 15, x2: 15, y1: 8, y2: 24 }), ...heads(true)].join('')
  }
  return svg.el('svg', {
    'aria-hidden' : 'true',
    class         : `tr ${of('key')}`,
    height        : 32,
    viewBox       : '0 0 30 32',
    width         : 30,
    xmlns         : 'http://www.w3.org/2000/svg'
  }, [swatches[mark]])
}

export const of = (mark: Mark): string => `tr-${mark}`

/**
 * A drawing as the file `mise figures` commits. A browser reads this file
 * inside an `<img>` element as a document of its own, which cannot reach the
 * site's stylesheet, so the file carries its own paper, the slots for both
 * color schemes as hexes, and the one rule set that reads them.
 */
export function standalone(drawing: string): string {
  const [, , across, down] = svg.viewBox(drawing)
  const sheet = [
    `.tr { ${tokens('light', name => PALETTE[name])} }`,
    `@media (prefers-color-scheme: dark) { .tr { ${tokens('dark', name => PALETTE[name])} } }`,
    rules()
  ].join('\n')
  return papered(
    drawing.replace('<svg ', `<svg width="${across}" height="${down}" `),
    `${svg.el('style', {}, [`\n${sheet}\n`])}\n`
  )
}

/**
 * The rules the site serves, where each slot points at the palette property
 * the site already declares and the theme's dark class points it at another,
 * so one rule set paints both schemes.
 */
export function themedCss(): string {
  return [`.tr { ${tokens('light', swatch)} }`, `.dark .tr { ${tokens('dark', swatch)} }`, rules()].join('\n')
}

export function token(slot: Slot): string {
  return `var(${property(slot)})`
}
