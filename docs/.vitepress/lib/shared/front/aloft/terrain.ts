import * as svg from '@tidemark/kit/drawing'

import type { Named } from '../cycle/plate.ts'
import { Level }      from './level.ts'

/**
 * The ground a take lays on the plate beneath its light, under the name its
 * paint goes by, with the levels of one kind it shows at each of `land` and
 * `sea`'s heights.
 */
export class Terrain {
  readonly land : readonly Level[]
  readonly name : string
  readonly sea  : readonly Level[]

  constructor(name: string, kind: Level['kind'], land: readonly number[], sea: readonly number[]) {
    this.land = land.map(height => new Level(kind, height))
    this.name = name
    this.sea  = sea.map(height => new Level(kind, height))
  }

  /**
   * Every level the terrain shows, the sea's first.
   */
  get levels(): readonly Level[] {
    return [...this.sea, ...this.land]
  }

  /**
   * The classes a drawing of the plate stands under, which paint this ground.
   */
  get scope(): string {
    return `tm-terrain tm-terrain-${this.name}`
  }

  /**
   * Lays the terrain over `bounds`, the part of the plate a drawing shows: the
   * sea filling it, the sea's levels over that, the land over those, drawn from
   * the shore `names` gives the drawing, and the land's levels over that. Each
   * level is the drawing's own path under the prefix `names` gives, or the path
   * in the file the site serves for the terrain where it gives none.
   */
  laid(bounds: svg.Attributes, names: Named): string {
    const place = names.terrain ? `#${names.terrain}` : `/terrain/${this.name}.svg#`
    return [
      svg.el('rect', { ...bounds, class: 'tm-terrain-sea' }),
      ...this.sea.map(level => level.used(place)),
      svg.el('use', { 'class': 'tm-terrain-land', 'fill-rule': 'evenodd', 'href': `#${names.shore}` }),
      ...this.land.map(level => level.used(place))
    ].join('')
  }
}

/**
 * A quiet ground telling the land from the sea, its contour lines carrying the
 * texture, as the talk's closing draws them.
 */
export const CONTOURED = new Terrain(
  'contoured',
  'contour',
  [200, 400, 600, 800, 1000],
  [-20, -50, -100, -150, -200, -250]
)
/**
 * Two clearly different grounds with one faint step where the shelf drops off.
 */
export const GROUNDS = new Terrain('grounds', 'step', [], [-100])
/**
 * The sea and the land in close tints of one hue, each deepening or rising in
 * translucent steps, as the talk's opening draws them.
 */
export const SOUNDINGS = new Terrain('soundings', 'step', [150, 400, 800], [-50, -100, -200])
/**
 * Every ground a take can lay on the plate.
 */
export const TERRAINS: readonly Terrain[] = [CONTOURED, GROUNDS, SOUNDINGS]
