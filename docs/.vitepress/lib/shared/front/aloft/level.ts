import * as svg from '@tidemark/kit/drawing'

import { of } from '../../drawing/paint.ts'

/**
 * One step of the terrain the plate's ground shows, read off the depth and
 * height grid, tinting all the water deeper than `height` or all the land
 * higher than it.
 */
export class Level {
  readonly height: number

  constructor(height: number) {
    this.height = height
  }

  /**
   * The name the level's path goes by, in a drawing and in the file the site
   * serves for it.
   */
  get name(): string {
    return `step${this.height}`
  }

  /**
   * Which of the land and the sea the level stands over.
   */
  get side(): 'land' | 'sea' {
    return this.height < 0 ? 'sea' : 'land'
  }

  /**
   * The level as the plate's ground draws it, its path named after `place`, the
   * address its name follows.
   */
  used(place: string): string {
    return svg.el('use', { class: of(`terrain-${this.side}-step`), href: `${place}${this.name}` })
  }
}
