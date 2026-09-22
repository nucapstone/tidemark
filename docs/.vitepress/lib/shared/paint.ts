import { PALETTE, type PaletteName } from './palette.ts'
import * as svg                      from './svg.ts'

export const FOCUSES = ['gauge', 'satellite', 'height', 'water'] as const

export type Focus = (typeof FOCUSES)[number]

/** Every stroke and fill a drawing may use, so a misspelled mark fails to compile. */
const MARKS = {
  anchor          : (paint: Paint) => `fill: none; stroke: ${paint.stand}; stroke-width: 1.75; stroke-linecap: round`,
  arrow           : (paint: Paint) => `fill: ${paint.deep}; stroke: none`,
  'arrow-unknown' : (paint: Paint) => `fill: ${paint.solve}; stroke: none`,
  bead            : (paint: Paint) => `fill: ${paint.pulse}; stroke: none`,
  'beam-stop'     : (paint: Paint) => `stop-color: ${paint.accent}`,
  built           : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 3; stroke-linecap: round`,
  cone            : ()             => 'fill: url(#tr-cone); stroke: none',
  'cone-stop'     : (paint: Paint) => `stop-color: ${paint.stand}`,
  craft           : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.ink}; stroke-width: 1.25; stroke-linejoin: round`,
  datum           : (paint: Paint) => `fill: none; stroke: ${paint.sand}; stroke-width: 1.25; stroke-dasharray: 8 5`,
  disc            : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.deep}; stroke-width: 1.25`,
  dotted          : (paint: Paint) => `fill: none; stroke: ${paint.deep}; stroke-width: 1.5; stroke-dasharray: 1.5 3.5; stroke-linecap: round`,
  edge            : (paint: Paint) => `fill: none; stroke: ${paint.accent}; stroke-width: 2.25`,
  footprint       : (paint: Paint) => `fill: none; stroke: ${paint.accent}; stroke-width: 4; stroke-opacity: 0.5`,
  glow            : (paint: Paint) => `fill: none; stroke: ${paint.accent}; stroke-width: 9; stroke-opacity: 0.26`,
  ground          : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1.25; stroke-linecap: round`,
  halo            : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1.5`,
  key             : ()             => 'overflow: visible; vertical-align: middle',
  known           : (paint: Paint) => `fill: none; stroke: ${paint.deep}; stroke-width: 1.5`,
  land            : (paint: Paint) => `fill: color-mix(in oklch, ${paint.shore} 38%, ${paint.ground}); stroke: none`,
  leader          : (paint: Paint) => `stroke: ${paint.deep}; stroke-width: 0.75; stroke-opacity: 0.75; fill: none`,
  leg             : (paint: Paint) => `fill: none; stroke: ${paint.leg}; stroke-width: 2; stroke-linecap: butt`,
  paper           : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.faint}; stroke-width: 1; vector-effect: non-scaling-stroke`,
  pin             : (paint: Paint) => `fill: ${paint.accent}; stroke: ${paint.leg}; stroke-width: 1`,
  rail            : (paint: Paint) => `fill: none; stroke: ${paint.faint}; stroke-width: 1`,
  reach           : ()             => 'fill: transparent; stroke: none',
  sea             : (paint: Paint) => `fill: ${paint.trace}; fill-opacity: 0.08; stroke: none`,
  sensor          : (paint: Paint) => `fill: ${paint.stand}; stroke: none`,
  serif           : (paint: Paint) => `fill: ${paint.ink}; font: italic 19px Georgia, "Times New Roman", serif; text-anchor: middle`,
  shade           : (paint: Paint) => `fill: none; stroke: ${paint.faint}; stroke-width: 3.25; stroke-linecap: butt; stroke-opacity: 0.3`,
  swath           : ()             => 'fill: url(#tr-beam); stroke: none',
  target          : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.accent}; stroke-width: 1.75`,
  'tick'          : (paint: Paint) => `fill: none; stroke: ${paint.sand}; stroke-width: 0.75`,
  'tick-mid'      : (paint: Paint) => `fill: none; stroke: ${paint.sand}; stroke-width: 1`,
  'tick-top'      : (paint: Paint) => `fill: none; stroke: ${paint.sand}; stroke-width: 1`,
  track           : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 0.75; stroke-dasharray: 2 7; stroke-opacity: 0.28`,
  trace           : (paint: Paint) => `fill: none; stroke: ${paint.trace}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round`,
  unknown         : (paint: Paint) => `fill: none; stroke: ${paint.solve}; stroke-width: 1.5; stroke-dasharray: 5 4`,
  'wash-stop'     : (paint: Paint) => `stop-color: ${paint.trace}`,
  witness         : (paint: Paint) => `stroke: ${paint.deep}; stroke-width: 0.75; stroke-opacity: 0.6; fill: none`
} as const

export type Mark = keyof typeof MARKS

/** Which marks a key may name, each drawn at swatch size from the very mark it stands for. */
export type Swatch = 'above' | 'below' | 'pass' | 'place' | 'solve'

/** What each slot is for, and the palette color each scheme resolves it to. */
export const SLOTS = ['accent', 'deep', 'faint', 'ground', 'ink', 'leg', 'pulse',
  'sand', 'shore', 'solve', 'stand', 'trace'] as const

export type Slot = (typeof SLOTS)[number]

type Paint = Record<Slot, string>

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
 * `theme/styles/base.css` sizes to the width of the prose column.
 */
export const PLATE_MARK = 'tr-plate'

/** One rule set for every drawing, painted from whatever the caller resolves each slot to. */
function recorderCss(paint: Paint, scope = '.tr'): string {
  const toned = { gauge: paint.stand, satellite: paint.accent } as const

  // The rules a class alone cannot carry, which are the numeral, a tone, and what a detail fades.
  const structure: [string, string][] = [
    ...Object.entries(toned).flatMap(([tone, color]) => [
      [`-tone-${tone} .tr-dotted`, `stroke: ${color}`],
      [`-tone-${tone} .tr-known`, `stroke: ${color}`],
      [`-tone-${tone} .tr-arrow`, `fill: ${color}`],
      [`-tone-${tone} .tr-witness`, `stroke: ${color}`]
    ] as [string, string][]),
    ['-pip text', `fill: ${paint.deep}; font: 600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; text-anchor: middle`],
    ['-focus [data-role]', 'opacity: 0.22'],
    // The shore is the scene rather than any one source, so a detail cut close fades it behind what it is about.
    ['-focus .tr-land', 'opacity: 0.4'],
    // A detail is cut close, so its strokes are held off the crop and drawn at the weight the scene draws them.
    ['-focus *', 'vector-effect: non-scaling-stroke'],
    ...FOCUSES.map(name => [`-focus-${name} [data-role="${name}"]`, 'opacity: 1'] as [string, string]),
    ...['gauge', 'height'].map(name =>
      [`-focus-${name} [data-role="sensor"]`, 'opacity: 1'] as [string, string])
  ]
  return [
    ...Object.entries(MARKS).map(([mark, rule]) => [`-${mark}`, rule(paint)] as [string, string]),
    ...structure
  ].map(([suffix, body]) => `${scope}${suffix} { ${body}; }`).join('\n')
}

/** The palette color one slot resolves to under a scheme. */
const hue = (scheme: keyof typeof PAINTS, slot: Slot): string => PALETTE[PAINTS[scheme][slot]]

/** The custom property one slot is declared under, which the theme sets per scheme. */
const property = (slot: Slot): string => `--tr-${slot}`

const resolved = (scheme: keyof typeof PAINTS): Paint =>
  Object.fromEntries(SLOTS.map(slot => [slot, hue(scheme, slot)])) as Paint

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
  // A framed detail carries its own origin, so the paper is laid where that frame starts.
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

/** The pair of arrowheads a called-out length stands between, at swatch size. */
const heads = (unknown: boolean): string[] =>
  ([[1, 1], [31, -1]] as const).map(([y, side]) => svg.el('path', {
    class : of(unknown ? 'arrow-unknown' : 'arrow'),
    d     : `M15 ${y} l-2.6 ${side * 9} h5.2 Z`
  }))

/** One length called out, toned the way the drawing tones it. */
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
 * site's stylesheet, so the file carries its own paper and its own rules for
 * both color schemes.
 */
export function standalone(drawing: string): string {
  const [, , across, down] = svg.viewBox(drawing)
  const sheet = [
    recorderCss(resolved('light')),
    '@media (prefers-color-scheme: dark) {',
    recorderCss(resolved('dark')),
    '}'
  ].join('\n')
  return papered(
    drawing.replace('<svg ', `<svg width="${across}" height="${down}" `),
    `${svg.el('style', {}, [`\n${sheet}\n`])}\n`
  )
}

/**
 * The rules the site serves, where each slot is a custom property the theme
 * redefines under its dark class, so one rule set paints both schemes.
 */
export function themedCss(): string {
  const tokens = (scheme: keyof typeof PAINTS) =>
    SLOTS.map(slot => `${property(slot)}: ${hue(scheme, slot)};`).join(' ')
  return [
    `.tr { ${tokens('light')} }`,
    `.dark .tr { ${tokens('dark')} }`,
    recorderCss(Object.fromEntries(SLOTS.map(slot => [slot, token(slot)])) as Paint)
  ].join('\n')
}

/** How a drawing names a slot's color, which the theme resolves to the palette per scheme. */
export const token = (slot: Slot): string => `var(${property(slot)})`
