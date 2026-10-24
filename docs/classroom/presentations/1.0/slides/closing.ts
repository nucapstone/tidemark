/**
 * Slide 9, the closing: the title over a quiet texture of the opening's own
 * land and depth lines at about a tenth of their strength, cleared behind the
 * words, so the slide keeps the opening's ground without its map, the ground
 * under the horizon seen as if through water. Thank you and the site, then the
 * thanks, the sources, and each of us with our GitHub account typed in, the
 * repository under them.
 */
import authors  from '../../../../.vitepress/lib/rendered/authors.json' with { type: 'json' }
import measured from '../../../../.vitepress/lib/rendered/title.json' with { type: 'json' }

import * as svg                        from '../../../../.vitepress/lib/shared/svg.ts'
import { seconds }                     from '../../beats/loop.ts'
import type { Scene, Slide }           from '../../beats/scene.ts'
import { H, W }                        from '../../stage/schemas.ts'
import type { Plated }                 from '../../stage/site.ts'
import { ramp, staged }                from '../../stage/svg.ts'
import { ICONS, monoWidth }            from '../../stage/type.ts'
import { lens, terrainMap, titleMark } from './ground.ts'

/**
 * The thanks over the credits, and the sources the data came from.
 */
const THANKS = {
  sources : 'Data from NASA and CNES, NOAA, USGS, and NERACOOS',
  thanks  : 'With thanks to Dr. Hannah Baranes and the Gulf of Maine Research Institute'
} as const

/**
 * The credits centered on the frame: the thanks and the sources, then each of
 * us over our GitHub account with its mark, and the repository under them.
 */
function credits(sc: Scene, y: number, parent: Element): void {
  const group               = sc.g({}, parent)
  let typing                = 2
  const lines: SVGElement[] = [
    sc.text(800, y, THANKS.thanks, 'tk-lede tk-mid text-ink', {}, group),
    sc.text(800, y + 36, THANKS.sources, 'tk-small tk-mid', {}, group)
  ]
  const handle = (cx: number, cy: number, words: string, into: Element): void => {
    const left = cx - (monoWidth(words, 24, 0) + 30) / 2
    svg.inserted(`<path d="${ICONS.github.d}"/>`, svg.node('g', {
      class     : 'tk-github',
      transform : `translate(${left} ${cy - 18}) scale(1.25)`
    }, into))
    // The account types itself in, a character at a time, once its line has risen.
    const typed = sc.text(left + 30, cy, words, 'tk-mono tk-handle', {}, into)
    const delay = typing++ * 0.14 + 0.35
    let shown   = words.length
    sc.tick(s => {
      const now = Math.round(words.length * s.p(1, words.length * 0.045, delay, svg.clamp))
      if (now !== shown) typed.textContent = words.slice(0, shown = now)
    })
  }
  authors.forEach(({ name, profile }, index) => {
    const cx     = 800 + (index - 1) * 330
    const person = sc.g({}, group)
    sc.text(cx, y + 118, name, 'tk-mid tk-credit-name', {}, person)
    handle(cx, y + 156, new URL(profile).pathname.slice(1), person)
    lines.push(person)
  })
  const repo = sc.g({}, group)
  handle(800, y + 222, import.meta.env.TIDEMARK_REPOSITORY, repo)
  lines.push(repo)
  lines.forEach((line, k) => {
    line.style.transitionDelay = `${k * 140}ms`
    sc.at(1, line, 'rise')
  })
}

/**
 * The ground under the horizon at `level` as if seen through water: the lines
 * of the map drawn `scale` of its size about the frame's lower right corner, a
 * little bluer there and wavering gently, bent by a field of noise that sways
 * slowly back and forth, while above the horizon they stay as they are. The
 * lines are gathered into one group over the ground's own fills, so one filter
 * does both to the lines alone, and a frame moves only the field.
 */
function underwater(sc: Scene, { world }: Plated, level: number, scale: number): void {
  const lines = svg.node('g', { class: 'tk-underwater' }, world)
  lines.append(...world.querySelectorAll(':scope > .tk-depth, :scope > .tk-height, :scope > .tr-coast'))
  // The map's own units, where the lines are drawn: the frame's left edge and the horizon carried back
  // through the scale.
  const [left, top] = [W - W / scale, H + (level - H) / scale]
  const below       = { height: H - top + 40, width: W - left + 80, x: left - 40, y: top }
  const defs        = sc.defs
  const filter      = staged(defs, 'water', { height: 3 * H, width: below.width, x: below.x, y: -H })
  const sway        = wavering(filter, below)
  lines.setAttribute('filter', `url(#${filter.id})`)
  sc.tick(() => {
    const now       = seconds()
    sway.dx.baseVal = 70 * Math.sin(svg.TAU * now / 19)
    sway.dy.baseVal = 16 * Math.sin(svg.TAU * now / 7.3)
  })
}

/**
 * The primitives of the water's filter over the lines `below` the horizon:
 * a field of noise across them, offset by the sway a frame moves, bending the
 * lines and tinting them a little bluer, and the lines above the horizon
 * merged back as they are. Hands back the offset the sway moves.
 */
function wavering(
  filter : SVGFilterElement,
  below  : Pick<DOMRect, 'height' | 'width' | 'x' | 'y'>
): SVGFEOffsetElement {
  svg.node('feTurbulence', {
    baseFrequency : '0.004 0.024',
    height        : below.height + 80,
    numOctaves    : 1,
    result        : 'field',
    seed          : 7,
    type          : 'fractalNoise',
    width         : below.width + 200,
    x             : below.x - 100,
    y             : below.y - 40
  }, filter)
  const sway = svg.node('feOffset', { ...below, in: 'field', result: 'swaying' }, filter)
  svg.node('feDisplacementMap', {
    ...below,
    in               : 'SourceGraphic',
    in2              : 'swaying',
    result           : 'bent',
    scale            : 9,
    xChannelSelector : 'R',
    yChannelSelector : 'G'
  }, filter)
  svg.node('feColorMatrix', {
    ...below,
    in     : 'bent',
    result : 'blue',
    type   : 'matrix',
    values : '0.8 0 0 0 0  0 0.94 0 0 0  0 0 1.16 0 0  0 0 0 1 0'
  }, filter)
  svg.node('feOffset', {
    height : below.y + H,
    in     : 'SourceGraphic',
    result : 'above',
    width  : below.width,
    x      : below.x,
    y      : -H
  }, filter)
  const merge = svg.node('feMerge', {}, filter)
  for (const part of ['above', 'blue']) svg.node('feMergeNode', { in: part }, merge)
  return sway
}

/**
 * Slide 9, the closing, in two beats: thank you, and the credits.
 */
export const CLOSING: Slide = {
  beats : ['Thank you', 'Credits'],
  cls   : 'tk-closing-slide',
  name  : 'Closing',

  draw(sc) {
    const scale  = 0.78
    const ground = terrainMap(sc, scale, 'tk-terrain-quiet')
    const id     = sc.id('clear')
    ramp('radialGradient', { cx: 800, cy: 470, id, r: 760 }, [[0, 0.88], [0.55, 0.6], [1, 0]], sc.defs)
    sc.el('rect', { fill: `url(#${id})`, height: H, width: W })
    // Only the lines drift: the map's world moves inside its fixed ground, so no edge of the frame ever
    // opens.
    ground.world.classList.add('tk-drift')
    ground.group.querySelectorAll<SVGElement>('.tk-contour').forEach((line, k) => {
      line.style.animationDelay = `${(k % 9) * 0.7}s`
      line.classList.add('tk-breathe')
    })
    // The horizon stands at the height of the stroke under the wordmark's m, two of the mark's units under
    // its baseline, and stops short of the title on either side, so no line crosses the wordmark, which spans
    // 470 to 1130.
    const level = 250 + 2 * 660 / measured.ink.wide
    underwater(sc, ground, level, scale)
    const horizon = sc.el('path', {
      class : 'tk-horizon tk-draw-across',
      d     : lens(0, 434, level) + lens(1166, W, level)
    })
    sc.on(beat => horizon.classList.toggle('on', beat >= 0))
    const words = sc.g()
    // The wordmark rises inside a group of its own, since a part that rises measures its moves from its own
    // box.
    const title = sc.g({}, words)
    titleMark(470, 250, 660, title)
    const thanks = sc.text(800, 350, 'Thank you.', 'tk-title tk-mid', {}, words)
    const site   = sc.text(800, 404, import.meta.env.TIDEMARK_HOST, 'tk-mono tk-mid tk-site', {}, words)
    for (const [k, part] of [title, thanks, site].entries()) {
      part.style.transitionDelay = `${k * 180}ms`
      sc.at(0, part, 'rise')
    }
    credits(sc, 486, words)
  }
}
