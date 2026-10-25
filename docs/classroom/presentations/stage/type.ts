/**
 * The type and chips on the stage at the site's declared steps: each step read
 * from `values.json` and magnified by the stage's zoom, the mono face's width,
 * the chips, the speaker's stamp among them, a schematic tag, a heading, a
 * counter, and the faint plate that backs words over a map.
 */
import values from '../../../.vitepress/lib/rendered/values.json' with { type: 'json' }

import * as svg       from '../../../.vitepress/lib/shared/drawing/svg.ts'
import { WIDGETS }    from '../../../.vitepress/lib/shared/identity/schemas.ts'
import type { Scene } from '../beats/scene.ts'
import * as schemas   from './schemas.ts'
import { pixels }     from './svg.ts'

/**
 * A chip as `chip` draws it, its group beside how wide it stands and where its
 * left edge falls.
 */
export interface Chip {
  group : SVGGElement
  left  : number
  width : number
}

/**
 * A chip's style: the compact button pill, the menu chip's tint and ring, or
 * the speaker's stamp on its opaque ground.
 */
export type ChipKind = keyof typeof KINDS

/**
 * How a chip is drawn beyond its kind and its words: the palette color a tint
 * takes, which side of `x` the chip stands on, a mark before its words, its
 * words left in their own case, its corner's radius, half its height, and the
 * em its words are tracked by.
 */
export interface Chipping {
  anchor? : 'end' | 'middle' | 'start'
  hue?    : string
  icon?   : keyof typeof ICONS
  lower?  : boolean
  round?  : number
  tall?   : number
  track?  : number
}

type Scale = 'radii' | 'sizes' | 'spaces' | 'strokes'

/**
 * The chips, each from the site's own: the compact button pill, the menu chip's
 * tint and ring on the same pill, and the stamp's height, every length a
 * declared step.
 */
export const CHIP = {
  icon : step('sizes', 12),
  pill : { pad: step('spaces', 7), round: 20 * schemas.ZOOM, size: step('sizes', 11), track: 0.1 },
  tall : step('spaces', 20)
} as const
/**
 * Whole numbers with their thousands marked, as every count on the stage
 * writes them.
 */
export const COUNT = new Intl.NumberFormat('en-US')
/**
 * The share of its size JetBrains Mono sets every glyph at, as the site's
 * dimension chip declares it, so a chip's width follows from its words.
 */
export const GLYPH = WIDGETS.title.chip.glyph
/**
 * The marks a chip can carry before its words, each a path drawn in its own
 * box.
 */
export const ICONS = {
  github: {
    box : 16,
    d   : 'M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 '
        + '0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 '
        + '0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 '
        + '1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 '
        + '1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 '
        + '1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 '
        + '3.58-8 8-8Z'
  }
} as const
/**
 * The class each kind of chip is drawn in, written out whole so the sheet
 * builds each one.
 */
const KINDS = { button: 'tk-chip-button', stamp: 'tk-chip-stamp', tint: 'tk-chip-tint' } as const
/**
 * The stamp naming the speaker, a chip whose right edge stands left of the
 * portrait's rim by a declared space, its height the words' size with a
 * declared space above and below them and the stroke round it, its corner and
 * its tracking its own, drawn by `chip` as its stamp.
 */
export const STAMP = {
  right : schemas.SPOT.cx - schemas.SPOT.r - step('spaces', 12),

  drawn: {
    anchor : 'end',
    round  : step('radii', 3),
    tall   : (step('sizes', 11) + 2 * step('spaces', 5) + 2 * step('strokes', 1.5)) / 2,
    track  : 0.14
  }
} as const

/**
 * The box a node's words stand in, where a group's box is the union of its
 * words' boxes, each line from its cap height to its descent, so the group's
 * own plate never counts toward it.
 */
function boxOf(part: SVGGraphicsElement): Pick<DOMRect, 'height' | 'width' | 'x' | 'y'> {
  if (part.tagName !== 'g') return part.getBBox()
  const texts = [...part.querySelectorAll('text')].filter(text => text.getBBox().width)
  if (texts.length === 0) return { height: 0, width: 0, x: 0, y: 0 }
  const boxes = texts.map(text => text.getBBox())
  const lines = texts.map(text => {
    const size = pixels(getComputedStyle(text).fontSize)
    const base = Number(text.getAttribute('y'))
    return [base - 0.68 * size, base + 0.22 * size] as const
  })
  const x = Math.min(...boxes.map(box => box.x))
  const y = Math.min(...lines.map(([top]) => top))
  return {
    height : Math.max(...lines.map(([, bottom]) => bottom)) - y,
    width  : Math.max(...boxes.map(box => box.x + box.width)) - x,
    x      : x,
    y      : y
  }
}

/**
 * A plate of the ground behind each of `parts`, fitted to its words with `pad`
 * around them once the faces have loaded, so a line over a busy map stands
 * clear without a box drawn round it.
 */
export function backed(
  parts : readonly SVGGraphicsElement[],
  pad   : readonly [number, number] = [14, 8],
  cls   : string = 'tk-backing'
): void {
  const plates = parts.map(part => {
    const plate = svg.node('rect', { class: cls, rx: 8 })
    if (part.tagName === 'g') part.prepend(plate)
    else part.before(plate)
    return plate
  })
  const lay = (): void => parts.forEach((part, index) => {
    const box = boxOf(part)
    if (!box.width) return
    svg.assign(plates[index]!, {
      height : box.height + 2 * pad[1],
      width  : box.width + 2 * pad[0],
      x      : box.x - pad[0],
      y      : box.y - pad[1]
    })
  })
  lay()
  void document.fonts.ready.then(lay)
}

/**
 * A chip on the stage: its words in the mono face's capitals, its width from
 * their count, standing on `cy` with `tall` half its height.
 */
export function chip(
  parent  : Element,
  kind    : ChipKind,
  x       : number,
  cy      : number,
  words   : string,
  options : Chipping = {}
): Chip {
  const spec  = CHIP.pill
  const { anchor = 'start', hue, icon, lower = false, tall = CHIP.tall } = options
  const { round = spec.round, track = spec.track } = options
  const text  = monoWidth(words, spec.size, track)
  const mark  = icon ? CHIP.icon + spec.pad * 0.75 : 0
  const width = text + mark + 2 * spec.pad
  const left  = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x
  const group = svg.node('g', { class: KINDS[kind], style: hue ? `--hue: var(${hue})` : null }, parent)
  svg.node('rect', { height: 2 * tall, rx: Math.min(round, tall), width, x: left, y: cy - tall }, group)
  if (icon) {
    const glyph = ICONS[icon]
    const place = `translate(${left + spec.pad} ${cy - CHIP.icon / 2}) scale(${CHIP.icon / glyph.box})`
    svg.node('path', { class: 'tk-chip-icon', d: glyph.d, transform: place }, group)
  }
  svg.node('text', {
    class : lower ? 'tk-chip-words tk-lower' : 'tk-chip-words',
    text  : words,
    x     : left + spec.pad + mark,
    y     : cy + spec.size * 0.36
  }, group)
  return { group, left, width }
}

/**
 * A number that counts to `to` when `beat` begins, its words written only when
 * the number it shows changes.
 */
export function counter(
  sc   : Scene,
  text : SVGTextElement,
  beat : number,
  to   : number,
  { delay = 0, duration = 1.2, from = 0 } = {}
): SVGTextElement {
  let shown = Number.NaN
  sc.tick(s => {
    const now = Math.round(svg.lerp(from, to, s.p(beat, duration, delay)))
    if (now !== shown) text.textContent = COUNT.format(shown = now)
  })
  return text
}

/**
 * A kicker and a title in the slide's top left, the guiding words a speaker
 * talks under.
 */
export function heading(
  sc      : Scene,
  kicker  : string,
  title   : string,
  options : { parent?: Element, x?: number, y?: number } = {}
): SVGGElement {
  const { parent = sc.svg, x = schemas.BOX.left, y = schemas.BOX.head } = options
  const group = sc.g({}, parent)
  if (kicker) sc.text(x, y, kicker, 'tk-label', {}, group)
  sc.text(x, y + 64, title, 'tk-title', {}, group)
  return group
}

/**
 * How wide a run of words in the mono face stands at `size`, tracked `track`
 * em between letters.
 */
export const monoWidth = (words: string, size: number, track: number): number =>
  words.length * size * (GLYPH + track) - size * track

/**
 * Reads a step the site declares on `scale`, magnified by the stage's zoom,
 * throwing where the site declares no such step.
 */
export function step(scale: Scale, value: number): number {
  if (!(values[scale] as readonly number[]).includes(value)) {
    throw new Error(`${value} is not a declared step of ${scale}`)
  }
  return value * schemas.ZOOM
}

/**
 * The gold chip that names a drawing whose values are schematic.
 */
export function tag(sc: Scene, x: number, y: number, words: string, parent: Element = sc.svg): SVGGElement {
  const group = sc.g({}, parent)
  const width = 30 + monoWidth(words, 18, 0.08)
  sc.el('rect', { class: 'tk-tag-pill', height: 36, rx: 18, width, x, y: y - 22 }, group)
  sc.text(x + 15, y + 2, words, 'tk-tag-words', {}, group)
  return group
}
