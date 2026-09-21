import { PALETTE, type PaletteName } from './palette.ts'
import * as svg                      from './svg.ts'

export const FOCUSES = ['gauge', 'satellite', 'height', 'water'] as const

export type Focus = (typeof FOCUSES)[number]

/** Every stroke and fill a drawing may use, so a misspelled mark fails to compile. */
const MARKS = {
  anchor     : (paint: Paint) => `fill: none; stroke: ${paint.stand}; stroke-width: 1.75; stroke-linecap: round`,
  arm        : (paint: Paint) => `stroke: ${paint.ink}; stroke-width: 1.25; fill: none`,
  arrow      : (paint: Paint) => `fill: ${paint.deep}; stroke: none`,
  'beam-stop': (paint: Paint) => `stop-color: ${paint.accent}`,
  built      : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 3; stroke-linecap: round`,
  cone       : (paint: Paint) => `fill: ${paint.trace}; fill-opacity: 0.12; stroke: ${paint.trace}; stroke-width: 0.75; stroke-linejoin: round`,
  craft      : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.ink}; stroke-width: 1.25; stroke-linejoin: round`,
  datum      : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1.25; stroke-dasharray: 8 5`,
  disc       : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.deep}; stroke-width: 1.25`,
  footprint  : (paint: Paint) => `fill: none; stroke: ${paint.accent}; stroke-width: 4; stroke-opacity: 0.5`,
  gap        : (paint: Paint) => `fill: none; stroke: ${paint.accent}; stroke-width: 3`,
  ghost      : (paint: Paint) => `fill: none; stroke: ${paint.trace}; stroke-width: 1.25; stroke-dasharray: 5 5`,
  ground     : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1.25; stroke-linecap: round`,
  halo       : (paint: Paint) => `fill: ${paint.ground}`,
  key        : ()             => 'overflow: visible; vertical-align: middle',
  known      : (paint: Paint) => `fill: none; stroke: ${paint.deep}; stroke-width: 1.5`,
  land       : (paint: Paint) => `fill: color-mix(in oklch, ${paint.sand} 38%, ${paint.ground}); stroke: none`,
  leader     : (paint: Paint) => `stroke: ${paint.deep}; stroke-width: 0.75; stroke-opacity: 0.75; fill: none`,
  nib        : (paint: Paint) => `fill: ${paint.mark}; stroke: ${paint.ink}; stroke-width: 1; stroke-linejoin: round`,
  paper      : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.faint}; stroke-width: 1; vector-effect: non-scaling-stroke`,
  pass       : (paint: Paint) => `fill: none; stroke: ${paint.faint}; stroke-width: 1`,
  rail       : (paint: Paint) => `fill: none; stroke: ${paint.faint}; stroke-width: 1`,
  reach      : ()             => 'fill: transparent; stroke: none',
  ring       : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.accent}; stroke-width: 2`,
  riser      : (paint: Paint) => `fill: none; stroke: ${paint.foot}; stroke-width: 1; stroke-opacity: 0.45`,
  sea        : (paint: Paint) => `fill: ${paint.trace}; fill-opacity: 0.08; stroke: none`,
  sensor     : (paint: Paint) => `fill: ${paint.trace}; stroke: none`,
  serif      : (paint: Paint) => `fill: ${paint.ink}; font: italic 19px Georgia, "Times New Roman", serif; text-anchor: middle`,
  'step-edge': (paint: Paint) => `fill: none; stroke: ${paint.foot}; stroke-width: 2; stroke-linejoin: miter`,
  'step-wash': (paint: Paint) => `fill: ${paint.foot}; fill-opacity: 0.16; stroke: none`,
  swath      : ()             => 'fill: url(#tr-beam); stroke: none',
  target     : (paint: Paint) => `fill: ${paint.ground}; stroke: ${paint.accent}; stroke-width: 1.75`,
  'tick'     : (paint: Paint) => `fill: none; stroke: ${paint.faint}; stroke-width: 0.75`,
  'tick-mid' : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1`,
  'tick-top' : (paint: Paint) => `fill: none; stroke: ${paint.ink}; stroke-width: 1`,
  trace      : (paint: Paint) => `fill: none; stroke: ${paint.trace}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round`,
  unknown    : (paint: Paint) => `fill: none; stroke: ${paint.deep}; stroke-width: 1.5; stroke-dasharray: 5 4`,
  'wash-stop': (paint: Paint) => `stop-color: ${paint.trace}`,
  witness    : (paint: Paint) => `stroke: ${paint.deep}; stroke-width: 0.75; stroke-opacity: 0.6; fill: none`
} as const

export type Mark = keyof typeof MARKS

/** Which marks a key may name, each drawn at swatch size from the very mark it stands for. */
export type Swatch = 'ring' | 'step' | 'trace'

/** What each slot is for, and the palette color each scheme resolves it to. */
export const SLOTS = ['accent', 'deep', 'faint', 'foot', 'ground', 'ink', 'mark', 'sand', 'stand', 'trace'] as const

export type Slot = (typeof SLOTS)[number]

type Paint = Record<Slot, string>

export const PAINTS: Record<'dark' | 'light', Record<Slot, PaletteName>> = {
  dark  : {
    accent : 'apricot',
    deep   : 'toronto-pale',
    faint  : 'muted',
    foot   : 'seacaller-lift',
    ground : 'dark-lift',
    ink    : 'ground',
    mark   : 'eureka',
    sand   : 'cashmere',
    stand  : 'celadon',
    trace  : 'toronto-mid'
  },
  light : {
    accent : 'apricot-ink',
    deep   : 'toronto-deep',
    faint  : 'muted-ink',
    foot   : 'seacaller',
    ground : 'ground-lift',
    ink    : 'grid',
    mark   : 'eureka',
    sand   : 'cashmere',
    stand  : 'celadon-ink',
    trace  : 'toronto'
  }
}

/** Which source each mark belongs to, so a key can light one and set the rest back. */
const SOURCES = ['gauge', 'satellite', 'foot'] as const

export type Source = (typeof SOURCES)[number]

/** The marks each source owns, which is the whole of what a key dims when it lights another. */
const OWNED: Record<Source, readonly Mark[]> = {
  foot      : ['step-wash', 'step-edge', 'riser'],
  gauge     : ['trace'],
  satellite : ['pass', 'gap', 'ring']
}

/**
 * The class a drawing carries where a page embeds it, which
 * `theme/styles/base.css` sizes to the width of the prose column.
 */
export const PLATE_MARK = 'tr-plate'

/** One rule set for every drawing, painted from whatever the caller resolves each slot to. */
function recorderCss(paint: Paint, scope = '.tr'): string {
  const toned = { gauge: paint.trace, satellite: paint.accent } as const

  // The rules a class alone cannot carry, which are the numeral, a tone, and what a detail fades.
  const structure: [string, string][] = [
    ...Object.entries(toned).flatMap(([tone, color]) => [
      [`-tone-${tone} .tr-known`, `stroke: ${color}`],
      [`-tone-${tone} .tr-arrow`, `fill: ${color}`],
      [`-tone-${tone} .tr-witness`, `stroke: ${color}`]
    ] as [string, string][]),
    ['-pip text', `fill: ${paint.deep}; font: 600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace; text-anchor: middle`],
    // A key lights one source by setting every mark the other two own back to a trace of itself.
    ...SOURCES.flatMap(source => SOURCES.filter(other => other !== source).flatMap(other =>
      OWNED[other].map(mark => [`-lit[data-lit="${source}"] .tr-${mark}`, 'opacity: 0.12'] as [string, string]))),
    ...Object.values(OWNED).flat().map(mark =>
      [`-lit .tr-${mark}`, 'transition: opacity 260ms cubic-bezier(0.32, 0.72, 0, 1)'] as [string, string]),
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

const resolved = (scheme: keyof typeof PAINTS): Paint =>
  Object.fromEntries(SLOTS.map(slot => [slot, PALETTE[PAINTS[scheme][slot]]])) as Paint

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

/** The swatch a key sets beside its words, drawn from the very mark it names. */
export function key(mark: Swatch): string {
  const swatches: Record<Swatch, string> = {
    ring  : svg.el('circle', { class: of('ring'), cx: 12, cy: 6, r: 4 }),
    step  : [
      svg.el('rect', { class: of('step-wash'), height: 5, width: 10, x: 2, y: 6 }),
      svg.el('rect', { class: of('step-wash'), height: 8, width: 10, x: 12, y: 3 }),
      svg.el('path', { class: of('step-edge'), d: 'M2 6 H12 V3 H22' })
    ].join(''),
    trace : svg.el('path', { class: of('trace'), d: 'M2 6 H22' })
  }
  return svg.el('svg', {
    'aria-hidden' : 'true',
    class         : `tr ${of('key')}`,
    height        : 12,
    viewBox       : '0 0 24 12',
    width         : 24,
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
    SLOTS.map(slot => `--tr-${slot}: ${PALETTE[PAINTS[scheme][slot]]};`).join(' ')
  return [
    `.tr { ${tokens('light')} }`,
    `.dark .tr { ${tokens('dark')} }`,
    recorderCss(Object.fromEntries(SLOTS.map(slot => [slot, `var(--tr-${slot})`])) as Paint)
  ].join('\n')
}
