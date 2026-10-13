import { randomLcg }       from 'd3-random'
import type { JSXElement } from 'satori/jsx'

import { PALETTE }                   from '../palette.ts'
import * as svg                      from '../svg.ts'
import { at, box, faded, mix, mono } from './elements.ts'
import { type Halo, PREVIEW, TONES } from './schemas.ts'
import type { Typeface }             from './type.ts'

/**
 * The halo's lettering, the dot at each end drawn into the card's drawing and
 * each letter set as its own box turned to stand on the circle.
 */
interface Lettered {
  dots    : string
  letters : JSXElement[]
}

/**
 * A blur `deviation` wide, drawn with room past its element's box on every
 * side so the blur is not cut off at the box's edge.
 */
const blur = (id: string, deviation: number): string => svg.el('filter', {
  'color-interpolation-filters' : 'sRGB',
  height                        : '220%',
  id                            : id,
  width                         : '220%',
  x                             : '-60%',
  y                             : '-60%'
}, [svg.el('feGaussianBlur', { stdDeviation: deviation })])

/**
 * A gradient's stop at `offset` in `color` at `opacity`.
 */
const stop = (offset: number, color: string, opacity = 1): string =>
  svg.el('stop', { offset, 'stop-color': color, 'stop-opacity': svg.fixed(opacity, 3) })

/**
 * One streak of the reflection, a pill `across` wide and `tall` high with its
 * top left at `x` and `y`.
 */
const streak = (x: number, y: number, across: number, tall: number, fill: string, opacity: number): string =>
  svg.el('rect', {
    fill           : fill,
    'fill-opacity' : svg.fixed(opacity, 2),
    height         : tall,
    rx             : tall / 2,
    width          : across,
    x              : x,
    y              : y
  })

/**
 * Where a gradient runs straight down the card, from `from` to `to`.
 */
const vertical = (id: string, from: number, to: number): svg.Attributes =>
  ({ gradientUnits: 'userSpaceOnUse', id, x1: 0, x2: 0, y1: from, y2: to })

/**
 * The night a section card is drawn on, lit in the section's `hue` where the
 * monogram stands on the horizon, its halo risen round `middle`, and each part
 * standing as `spec` sets it.
 */
export class Night {
  readonly #glow   : string
  readonly #hue    : string
  readonly #middle : svg.Point
  readonly #pale   : string
  readonly #spec   : Halo

  constructor(hue: string, middle: svg.Point, spec: Halo = PREVIEW.halo) {
    this.#glow   = mix(hue, TONES.ink, 0.25)
    this.#hue    = hue
    this.#middle = middle
    this.#pale   = mix(hue, TONES.ink, 0.55)
    this.#spec   = spec
  }

  /**
   * A faint echo of the halo's ring in the water, flattened and cut into thin
   * slices that thicken and part as they fall away from the horizon.
   */
  get echo(): string {
    const { echo: echoed, horizon, ring } = this.#spec
    const slices: string[]                = []
    for (let y = 3; y < echoed.depth;) {
      const tall = 2.2 + y / 26
      slices.push(svg.el('rect', { height: tall, width: PREVIEW.width, y: horizon + y }))
      y += tall + 2.5 + y / 9
    }
    const flattened = `translate(0 ${horizon}) scale(1 ${-echoed.squash}) translate(0 ${-horizon})`
    const ringed = {
      fill           : 'none',
      filter         : 'url(#soft)',
      stroke         : this.#glow,
      'stroke-width' : 10
    }

    return svg.el('clipPath', { id: 'below' }, slices)
         + svg.el('g', { 'clip-path': 'url(#below)', opacity: echoed.opacity }, [
           svg.el('g', { transform: flattened }, [svg.circle(this.#middle, ring, ringed)])
         ])
  }

  /**
   * The halo half risen round the light, a wide haze, a luminous ring, and a
   * fine ring inside it, cut off at the horizon.
   */
  get risen(): string {
    const { horizon, inner, ring } = this.#spec
    const middle                   = this.#middle
    const rings                    = [
      svg.circle(middle, ring, {
        filter           : 'url(#haze)',
        stroke           : this.#hue,
        'stroke-opacity' : 0.16,
        'stroke-width'   : 70
      }),
      svg.circle(middle, ring, {
        filter           : 'url(#soft)',
        stroke           : this.#glow,
        'stroke-opacity' : 0.62,
        'stroke-width'   : 12
      }),
      svg.circle(middle, ring, { stroke: this.#pale, 'stroke-opacity': 0.55 }),
      svg.circle(middle, inner, { stroke: this.#glow, 'stroke-opacity': 0.7, 'stroke-width': 1.2 })
    ]
    return svg.el('clipPath', { id: 'above' }, [svg.el('rect', { height: horizon, width: PREVIEW.width })])
         + svg.el('g', { 'clip-path': 'url(#above)', fill: 'none' }, rings)
  }

  /**
   * The light's reflection broken into fine streaks that widen and fade as they
   * fall away from the horizon, the brightest flecks nearest the light.
   */
  get shimmer(): string {
    const { horizon, shimmer: spread } = this.#spec
    const hue                          = this.#hue
    const random                       = randomLcg(spread.seed)
    const [middle]                     = this.#middle
    const bottom                       = PREVIEW.height
    const hot                          = mix(hue, TONES.ink, 0.45)
    const parts: string[]              = []
    for (let y = horizon + 4; y < bottom - 3;) {
      const depth  = (y - horizon) / (bottom - horizon)
      const reach  = (22 + 210 * depth) * spread.reach
      const pieces = 1 + Math.floor(random() * (2 + 2 * depth))
      for (let piece = 0; piece < pieces; piece++) {
        const off     = (random() - 0.5) * 2 * reach
        const across  = (6 + random() * 40) * (0.45 + 1.1 * depth)
        const opacity = (0.82 * (1 - depth) ** 1.25 + 0.04) * Math.exp(-1.7 * (off / reach) ** 2)
        const tall    = 0.9 + 2.4 * (1 - depth) * (0.4 + random())
        if (opacity >= 0.03) parts.push(streak(middle + off - across / 2, y, across, tall, hue, opacity))
      }
      if (depth < 0.4 && random() < 0.55) {
        const across = 3 + random() * 9
        const off    = (random() - 0.5) * 1.4 * reach
        parts.push(streak(middle + off - across / 2, y - 0.5, across, 1.6, hot, 0.95 - depth * 1.6))
      }
      y += 3 + 6 * depth * (0.5 + random())
    }
    return parts.join('')
  }

  /**
   * The sky darkening upward from the horizon, the water darkening downward
   * from it, a glow of the section's color where the light sits, and the
   * horizon drawn in that color, beside the blurs the halo's light is drawn
   * through.
   */
  get sky(): string {
    const { height, width } = PREVIEW
    const { glow, horizon } = this.#spec
    const hue               = this.#hue
    const glowing           = {
      cx            : this.#middle[0],
      cy            : horizon,
      gradientUnits : 'userSpaceOnUse',
      id            : 'glow',
      r             : glow.radius
    }

    return [
      svg.el('defs', {}, [
        svg.el('linearGradient', vertical('sky', 0, horizon), [
          stop(0, mix(TONES.deep, TONES.dark, 0.7)), stop(1, mix(PALETTE.toronto, TONES.deep, 0.32))
        ]),
        svg.el('linearGradient', vertical('water', horizon, height), [
          stop(0, mix(TONES.deep, TONES.dark, 0.85)), stop(1, TONES.dark)
        ]),
        svg.el('radialGradient', glowing, [
          stop(0, hue, glow.strength), stop(0.45, hue, glow.strength * 0.24), stop(1, hue, 0)
        ]),
        blur('glint', 2), blur('haze', 26), blur('soft', 7)
      ]),
      svg.el('rect', { fill: 'url(#sky)', height: horizon, width }),
      svg.el('rect', { fill: 'url(#water)', height: height - horizon, width, y: horizon }),
      svg.el('rect', { fill: 'url(#glow)', height, width }),
      svg.el('path', {
        d                : svg.level(horizon, 0, width),
        stroke           : hue,
        'stroke-opacity' : 0.55,
        'stroke-width'   : 1.5
      })
    ].join('')
  }

  /**
   * Sparse stars over the upper sky, fainter toward the horizon, each kept out
   * of every box in `spec.clear`, where the title and the halo stand.
   */
  get stars(): string {
    const { clear, horizon, stars: field } = this.#spec
    const random                           = randomLcg(field.seed)
    const kept                             = ([x, y]: svg.Point): boolean =>
      !clear.some(([left, top, across, down]) => x > left && x < left + across && y > top && y < top + down)
    const lit: string[] = []
    for (let tries = 0; lit.length < field.count && tries < field.count * 40; tries++) {
      const spot    = [8 + random() * (PREVIEW.width - 16), 8 + random() * (horizon - 120)] as const
      const radius  = 0.45 + random() ** 4 * 1.5
      const opacity = (0.22 + random() * 0.6) * (1 - 0.75 * spot[1] / horizon)
      const fill    = random() < 0.3 ? TONES.pale : TONES.ink
      if (kept(spot)) lit.push(svg.circle(spot, radius, { fill, 'fill-opacity': svg.fixed(opacity, 2) }))
    }
    return lit.join('')
  }

  /**
   * Sets `content` round the top of the halo's fine ring, `spec.rim` past it,
   * in `face`'s capitals, at the largest whole size up to `spec.letters.size`
   * that fits `spec.sweep` degrees, with a dot `spec.gap` past each end. Each
   * letter glows in the section's color beneath the paler ink it is struck in.
   */
  lettered(face: Typeface, content: string): Lettered {
    const spec     = this.#spec
    const middle   = this.#middle
    const radius   = spec.inner + spec.rim
    const tracked  = (size: number): number => size * spec.letters.tracking
    const spaced   = (size: number): number => face.width(content, size, tracked(size))
    const size     = Math.min(spec.letters.size, Math.floor(spec.sweep * svg.DEGREE * radius / spaced(1)))
    const shadow   = `0 0 4px ${faded(this.#hue, 0.6)}`
    const base     = face.baseline(size)
    const lifted   = radius + face.capitals(size) / 2
    const onCircle = (angle: number, reach: number): svg.Point =>
      [middle[0] + reach * Math.sin(angle), middle[1] - reach * Math.cos(angle)]
    let angle = -spaced(size) / radius / 2

    const letters = [...content].map(letter => {
      const advance = face.width(letter, size)
      const turn    = angle + advance / 2 / radius
      const [x, y]  = onCircle(turn, radius)
      angle        += (advance + tracked(size)) / radius
      return box(at(x - advance / 2, y - base, {
        height          : size,
        transform       : `rotate(${svg.fmt(turn / svg.DEGREE)}deg)`,
        transformOrigin : `${svg.fmt(advance / 2)}px ${svg.fmt(base)}px`,
        width           : advance
      }), mono(letter, this.#pale, size, 0, { textShadow: shadow }))
    })
    const ends   = [-1, 1].map(side => onCircle(side * (spaced(size) / 2 + spec.gap) / radius, lifted))
    const glints = ends.map(end => svg.circle(end, spec.dot, { fill: this.#hue }))
    const dots   = svg.el('g', { filter: 'url(#glint)', opacity: 0.6 }, glints)
                  + ends.map(end => svg.circle(end, spec.dot, { fill: this.#pale })).join('')

    return { dots, letters }
  }
}
