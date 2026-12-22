/**
 * Slide 7, from a pass to one residual: Maine's coast falls to Bar Harbor,
 * where one real pass's samples sweep in and the 5 km ring and the coast sort
 * them. Beside it a card on a tape holds the kept heights with their median
 * held against the mean, the datum chain the h hops down to the gauge's water
 * and the residual, and Bar Harbor's record of residuals with its offset and
 * spread.
 */
import type { Slide } from '../../beats/scene.ts'
import { heading } from '../../stage/type.ts'
import { chain } from './residual-chain.ts'
import { CARD, row } from './residual-ink.ts'
import { glide, lens } from './residual-lens.ts'
import { record } from './residual-record.ts'
import { RECORDING, SAID } from './residual-said.ts'
import { spread } from './residual-spread.ts'
import { fx } from './motion.ts'
import { EASE, clock, run } from './timeline.ts'

/**
 * Where the flat lens's center rises to, which the datum chain's first level
 * steps down from.
 */
const LIFT = row(0) - 60

/**
 * Slide 7 in its five beats: the pass and its sorting, the median, the datum
 * chain, the gauge and the residual, and the record.
 */
export const RESIDUAL: Slide = {
  beats: ['The pass', 'The median', 'The datum chain', 'The residual', 'The record'],
  cls: 'tk-residual',
  name: 'From a pass to one residual',

  draw(sc) {
    const read = clock(RECORDING)
    const last = RECORDING.starts[4]!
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
      run(now, SAID.ellipsoid - 1.3, 0.9, EASE.inOut) * (1 - run(now, last - 1.3, 0.7, EASE.inOut))
    const datums = chain(sc, tape, hist.head, LIFT, flat)
    const tally = record(sc, tape)
    sc.tick(s => {
      const now = read(s)
      const tilt = flat(now)
      const lap = run(now, SAID.ellipsoid - 1.1, 0.7, EASE.inOut) + run(now, last - 0.94, 0.7, EASE.inOut)
      const flash = run(now, SAID.stray - 0.2, 0.4) * (1 - run(now, SAID.stray + 1.2, 0.6))
      const kept = 1 - 0.55 * run(now, SAID.median - 0.7, 1.4, glide)
      const wide = 0.04 + 0.96 * run(now, SAID.median - 1.1, 0.9, glide)
      card.setAttribute('opacity', fx(run(now, SAID.median - 1.1, 0.9, glide)))
      card.setAttribute('transform', `translate(${fx(CARD.left * (1 - wide))} 0) scale(${wide.toFixed(4)} 1)`)
      ball.paint(now, { kept, lift: LIFT, shore: flash, tilt })
      tape.setAttribute('transform', `translate(0 ${fx(-CARD.height * lap)})`)
      hist.paint(now)
      datums.paint(now)
      tally.paint(now)
    })
  }
}
