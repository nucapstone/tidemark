/**
 * Slide 7, from a pass to one residual: on Maine's coast at Bar Harbor, one
 * real pass's samples sweep in and the 5 km ring and the coast sort them. Beside it a card on a tape holds the kept heights with their median
 * held against the mean, the datum chain the h hops down to the gauge's water
 * and the residual, and Bar Harbor's record of residuals with its offset and
 * spread.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { chain } from './residual-chain.ts'
import * as grains from './residual-grain.ts'
import { CARD, row, scrolled, unfold } from './residual-ink.ts'
import { glide, lens } from './residual-lens.ts'
import { record } from './residual-record.ts'
import { RECORDED, RECORDING, SAID } from './residual-said.ts'
import { spread } from './residual-spread.ts'
import { EASE, clock, run } from './timeline.ts'

/**
 * Where the flat lens's center rises to, which the datum chain's first level
 * steps down from.
 */
const LIFT = row(0) - 66

/**
 * Slide 7 in its five beats: the pass and its sorting, the median, the datum
 * chain, the gauge and the residual, and the record.
 */
export const RESIDUAL: Slide = {
  ahead: () => {
    grains.washAhead()
    return grains.rasterAhead()
  },
  beats: ['The pass', 'The median', 'The datum chain', 'The residual', 'The record'],
  cls: 'tk-residual',
  name: 'From a pass to one residual',

  draw(sc) {
    const read = clock(RECORDING)
    const last = RECORDED
    const drift = grains.grain(sc)
    const ball = lens(sc)
    heading(sc, 'METHODS', 'From a pass to one residual')
    const card = sc.el('rect', {
      class: 'tk-card',
      height: CARD.height,
      rx: 18,
      width: CARD.right - CARD.left,
      x: CARD.left,
      y: CARD.top
    })
    const clipId = sc.id('card')
    sc.el(
      'rect',
      { height: CARD.height, width: CARD.right - CARD.left, x: CARD.left, y: CARD.top },
      sc.el('clipPath', { id: clipId }, sc.defs)
    )
    const tape = sc.g({}, sc.g({ 'clip-path': `url(#${clipId})` }))
    const hist = spread(sc, tape)
    const flat = (now: number): number =>
      run(now, SAID.ellipsoid - 1.4, 1.1, glide) * (1 - run(now, last - 1, 1.1, glide))
    const datums = chain(sc, tape, hist.head, LIFT, flat)
    const tally = record(sc, tape)
    sc.tick(s => {
      const now = read(s)
      const tilt = flat(now)
      const lap = run(now, SAID.ellipsoid - 1.3, 1, EASE.inOut) + run(now, last - 0.9, 1, EASE.inOut)
      const flash = run(now, SAID.stray - 0.86, 0.4) * (1 - run(now, SAID.stray + 0.44, 0.35))
      const kept = 1 - 0.55 * run(now, SAID.median - 0.7, 1.4, glide)
      drift(now)
      unfold(card, SAID.median - 1.1, now)
      ball.paint(now, { kept, lift: LIFT, shore: flash, tilt })
      scrolled(tape, lap)
      hist.paint(now)
      datums.paint(now)
      tally.paint(now)
    })
  }
}
