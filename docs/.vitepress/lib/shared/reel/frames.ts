import * as svg from '@tidemark/kit/drawing'

import { type Drawing, of } from '../drawing/paint.ts'
import { REELING }          from './schemas.ts'

/**
 * One drawing in motion, as a reel plays it: what it shows, which a reader
 * hears in place of it, and every frame of one loop, each `delay` milliseconds
 * after the last, the last running on into the first.
 */
export interface Take {
  frames : (delay: number) => Drawing[]
  said   : string
}

/**
 * How far through a loop `period` seconds long each of its frames stands,
 * `delay` milliseconds apart, from 0 up to the frame before the loop runs on
 * into its first.
 */
export const turns = (period: number, delay: number): number[] =>
  Array.from({ length: Math.round(period * 1000 / delay) }, (_, index) => index * delay / (period * 1000))

/**
 * How a drawing `across` by `down` in its own units fills a reel `width`
 * pixels across: the box it fills, whole pixels down, and the scale that
 * takes it there.
 */
export class Framing {
  readonly box   : svg.Box
  readonly scale : number

  constructor(across: number, down: number, width = REELING.width) {
    this.scale = width / across
    this.box   = [0, 0, width, Math.round(down * this.scale)]
  }

  /**
   * Lays a frame on the reel's ground, a sheet of paper filling its box and
   * carrying the faint edge the drawings' paper takes, so the frame reads as
   * one card on either of GitHub's grounds.
   *
   * Args:
   *   label : What the frame shows, which a reader hears in place of it.
   *   marks : What stands on the ground.
   *   box   : The frame's box in the pixels of the reel, the framing's own
   *     where none is given.
   */
  grounded(label: string, marks: readonly string[], box: svg.Box = this.box): Drawing {
    const [, , across, down] = box
    const paper              = svg.el('rect', {
      class  : of('paper'),
      height : down - 1,
      width  : across - 1,
      x      : 0.5,
      y      : 0.5
    })
    return { box, label, marks: [paper, ...marks] }
  }

  /**
   * Draws `marks` at the framing's scale, from their own units to the reel's
   * pixels.
   */
  scaled(marks: readonly string[]): string {
    return svg.el('g', { transform: `scale(${svg.fixed(this.scale, 4)})` }, marks)
  }
}
