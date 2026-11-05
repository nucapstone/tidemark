import * as svg from '@tidemark/kit/drawing'

import { of }         from '../../drawing/paint.ts'
import type { Named } from '../cycle/plate.ts'
import { Level }      from './level.ts'

/**
 * The ground laid on the plate beneath the passes' light, under the name of the
 * file the site serves its levels in, with the steps it shows at each of `land`
 * and `sea`'s heights.
 */
export class Terrain {
  readonly land : readonly Level[]
  readonly name : string
  readonly sea  : readonly Level[]

  constructor(name: string, land: readonly number[], sea: readonly number[]) {
    this.land = land.map(height => new Level(height))
    this.name = name
    this.sea  = sea.map(height => new Level(height))
  }

  /**
   * The address the site serves the terrain's levels at, from the site's root.
   */
  get file(): string {
    return `/terrain/${this.name}.svg`
  }

  /**
   * Every level the terrain shows, the sea's first.
   */
  get levels(): readonly Level[] {
    return [...this.sea, ...this.land]
  }

  /**
   * The paint a drawing's group holding the terrain takes.
   */
  get paint(): string {
    return of('terrain')
  }

  /**
   * Lays the terrain over `bounds`: the sea filling it, the sea's levels over
   * that, the land over those, drawn from the shore `names` gives the drawing,
   * and the land's levels over that. Each level is the drawing's own path under
   * the prefix `names` gives, or the path in the file the site serves for the
   * terrain where it gives none.
   */
  laid(bounds: svg.Attributes, names: Named): string {
    const place = names.terrain ? `#${names.terrain}` : `${this.file}#`
    return [
      svg.el('rect', { ...bounds, class: of('terrain-sea') }),
      ...this.sea.map(level => level.used(place)),
      svg.el('use', { 'class': of('terrain-land'), 'fill-rule': 'evenodd', 'href': `#${names.shore}` }),
      ...this.land.map(level => level.used(place))
    ].join('')
  }
}

/**
 * The sea and the land in close tints of one hue, each deepening or rising in
 * translucent steps.
 */
export const SOUNDINGS = new Terrain('soundings', [150, 400, 800], [-50, -100, -200])
