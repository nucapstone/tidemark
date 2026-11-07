import * as svg from '@tidemark/kit/drawing'

import { of }               from '../../drawing/paint.ts'
import type { Flight }      from '../cycle/flight.ts'
import type { Lighting }    from '../cycle/frame.ts'
import type { Named }       from '../cycle/plate.ts'
import { Ground }           from './ground.ts'
import type { Laid, Light } from './light.ts'

/**
 * A pass's light as the attributes of the marks that draw it at one moment: the
 * group under the way it flies and the path inside it, beside the gradient its
 * light rises along where its front stands inside what is drawn.
 */
export interface Shone {
  group  : svg.Attributes
  number : number
  path   : svg.Attributes
  rise?  : svg.Attributes
}

/**
 * A gradient's stop, its offset along the gradient beside the share of its ink
 * it stands at.
 */
type Stop = readonly [offset: number, ink: number]

/**
 * The stops of the gradient a pass's light rises along behind its front.
 */
const RISEN: readonly Stop[] = [[0, 1], [1, 0]]

/**
 * Ink standing at `ends` at both ends of a gradient and at `middle` from
 * `share` of the way in from each, as each stop's offset beside its ink.
 */
const framed = (ends: number, middle: number, share: number): Stop[] =>
  [[0, ends], [share, middle], [1 - share, middle], [1, ends]]

/**
 * The id a part of the light takes in a drawing, after the drawing's shore,
 * which a page holding two drawings keeps apart.
 */
const partOf = ({ shore }: Named, ...parts: readonly (number | string)[]): string =>
  [shore, ...parts].join('-')

/**
 * The mask `id` across the part of the plate a drawing shows, holding the
 * marks `drawn` lays across that part's box.
 */
function masked(
  { layout: { shown }, network: { plate } } : Lighting,
  id                                        : string,
  drawn                                     : (bounds: svg.Attributes) => readonly string[]
): string {
  const bounds = plate.part(shown)
  return svg.el('mask', { ...bounds, id, maskUnits: 'userSpaceOnUse' }, drawn(bounds))
}

/**
 * The stops of a gradient in `color`, each at its offset along the gradient
 * beside the share of its ink it stands at.
 */
export const stopped = (color: string, stops: readonly Stop[]): string[] =>
  stops.map(([offset, ink]) => svg.el('stop', {
    'offset'       : svg.percent(offset),
    'stop-color'   : color,
    'stop-opacity' : svg.fixed(ink, 3)
  }))

/**
 * The marks of each pass's light as a `Light` lays them, either as one drawing or
 * as what stands still of it beside what changes from frame to frame.
 */
export class Swaths {
  readonly #light: Light

  constructor(light: Light) {
    this.#light = light
  }

  /**
   * What stands still of the light in a drawing laid out as `lighting` reads,
   * inside the ids `names` gives it: each pass's gradient across its swath and
   * the mask along its front, and the mask keeping the light to the water.
   */
  still(lighting: Lighting, names: Named): string {
    return [
      ...lighting.network.flights.flatMap(flight => [
        this.#across(partOf(names, flight.number), Ground.of(flight, lighting.network.plate), lighting),
        this.#fronted(flight, lighting, names)
      ]),
      this.#water(lighting, names)
    ].join('')
  }

  /**
   * The stops of the gradient each pass's light rises along behind its front.
   */
  get risen(): string {
    return stopped('#fff', RISEN).join('')
  }

  /**
   * The address of the mask keeping the light to the water, inside the ids
   * `names` gives a drawing.
   */
  sea(names: Named): string {
    return `url(#${partOf(names, 'sea')})`
  }

  /**
   * Each lit pass at one moment, as the attributes of the marks that draw it,
   * inside the ids `names` gives a drawing.
   */
  shone(lighting: Lighting, names: Named): Shone[] {
    return lighting.network.flights.flatMap(flight => {
      const pass = this.#light.laid(flight, lighting)
      return pass ? [this.#shining(pass, names)] : []
    })
  }

  /**
   * Each pass's two half swaths over the coast at one moment, drawn across the
   * part of the plate a drawing shows, inside the ids `names` gives the
   * drawing.
   */
  drawn(lighting: Lighting, names: Named): string {
    const passes = lighting.network.flights.flatMap(flight => this.#light.laid(flight, lighting) ?? [])
    if (passes.length === 0) return ''
    return svg.el('g', { class: of('cycle-swath') }, [
      svg.el('defs', {}, [
        ...passes.flatMap(pass => [
          this.#across(partOf(names, pass.flight.number), pass.ground, lighting),
          this.#front(pass, lighting, names)
        ]),
        this.#water(lighting, names)
      ]),
      svg.el('g', { class: of('cycle-glow'), mask: this.sea(names) },
        passes.map(pass => this.#pass(pass, names)))
    ])
  }

  /**
   * The gradient lighting a pass's whole swath across the track, named `id`,
   * from its left half's outer edge to its right half's along the line across
   * it in the middle of the stretch a drawing shows, dark across the gap at
   * nadir between them.
   */
  #across(id: string, ground: Ground, { layout: { shown } }: Lighting): string {
    const [from, to]                                         = ground.shown(shown)
    const [[leftInner, leftOuter], [rightInner, rightOuter]] = ground.across((from + to) / 2)
    const width  = svg.distance(leftOuter, rightOuter)
    const offset = (point: svg.Point): number => svg.distance(leftOuter, point) / width
    const shares = svg.range(0, 1, 1 / (this.#light.laying.stops - 1))
    const lit    = [[offset(leftInner), 0], [offset(rightInner), 1]].flatMap(([inner, outer]) =>
      shares.map(share => [svg.lerp(inner!, outer!, share), this.#light.lit(share)] as const))
    const [[x1, y1], [x2, y2]] = [leftOuter, rightOuter]
    return svg.el('linearGradient', { gradientUnits: 'userSpaceOnUse', id, x1, x2, y1, y2 },
      stopped('currentColor', lit.toSorted(([one], [other]) => one - other)))
  }

  /**
   * The mask a pass's light rises along behind its front, from none at the
   * front to all of it the laying's soft stretch behind, or nothing where that
   * light has finished rising.
   */
  #front(pass: Laid, lighting: Lighting, names: Named): string {
    const shining = this.#shining(pass, names)
    if (!shining.rise) return ''
    return [
      svg.el('linearGradient', shining.rise, stopped('#fff', RISEN)),
      this.#fronted(pass.flight, lighting, names)
    ].join('')
  }

  /**
   * The mask a pass's light rises along, reading the gradient its front moves.
   */
  #fronted({ number }: Flight, lighting: Lighting, names: Named): string {
    const id = partOf(names, 'front', number)
    return masked(lighting, id, bounds => [svg.el('rect', { ...bounds, fill: `url(#${id}-rise)` })])
  }

  /**
   * A pass's light under the way it flies and its number, standing at its share
   * and rising behind its front while the front stands inside what is drawn.
   */
  #pass(pass: Laid, names: Named): string {
    const { group, path } = this.#shining(pass, names)
    return svg.el('g', group, [svg.el('path', path)])
  }

  /**
   * The attributes of the marks drawing a pass's light at one moment.
   */
  #shining({ flight, from, front, ground, rising, share, to }: Laid, names: Named): Shone {
    const id = partOf(names, 'front', flight.number)
    const [[x1, y1], [x2, y2]] = rising ? [ground.nadir(front - this.#light.laying.soft), ground.nadir(front)] : [[0, 0], [0, 0]]
    return {
      number : flight.number,
      group  : {
        'class'     : flight.hue,
        'data-pass' : flight.number,
        ...share < 1 ? { opacity: svg.fixed(share, 3) } : {}
      },
      path: {
        d    : svg.polygon(ground.outline(from, to)),
        fill : `url(#${partOf(names, flight.number)})`,
        ...rising ? { mask: `url(#${id})` } : {}
      },
      ...rising ? { rise: { gradientUnits: 'userSpaceOnUse', id: `${id}-rise`, x1, x2, y1, y2 } } : {}
    }
  }

  /**
   * The mask keeping the light to the water and off the edges of the part of
   * the plate a drawing shows: a white fill fading toward its top and foot,
   * beneath a black one rising toward its sides, beneath the land in black.
   */
  #water(lighting: Lighting, names: Named): string {
    const { edge }       = this.#light.laying
    const { height }     = lighting.layout.shown
    const { width }      = lighting.network.plate
    const [down, across] = [partOf(names, 'sea', 'down'), partOf(names, 'sea', 'across')]
    return [
      svg.el('linearGradient', { id: down, x2: 0, y2: 1 }, stopped('#fff', framed(0, 1, edge / height))),
      svg.el('linearGradient', { id: across }, stopped('#000', framed(1, 0, edge / width))),
      masked(lighting, partOf(names, 'sea'), bounds => [
        svg.el('rect', { ...bounds, fill: `url(#${down})` }),
        svg.el('rect', { ...bounds, fill: `url(#${across})` }),
        svg.el('use', { fill: '#000', href: `#${names.shore}` })
      ])
    ].join('')
  }
}
