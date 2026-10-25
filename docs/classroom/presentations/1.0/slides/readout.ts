/**
 * Slide 6's readout: one figure that tells the story, its words under it, and
 * on the last beat the uncertainties as bars.
 */
import { bisectRight } from 'd3-array'

import { clamp, lerp }          from '../../../../.vitepress/lib/shared/drawing/svg.ts'
import { cubicOut, smoothstep } from '../../../../.vitepress/lib/shared/drawing/timing.ts'
import * as pass                from '../../../../.vitepress/lib/shared/heights/pass.ts'
import type { Scene }           from '../../beats/scene.ts'
import { opacityTo }            from '../../stage/svg.ts'
import { COUNT }                from '../../stage/type.ts'
import { PACE, type State }     from './reductions.ts'

/**
 * How long a change of words on the readout takes, the old going out and then
 * the new coming in, in seconds.
 */
const SWAP = { in: 0.32, out: 0.16 } as const
/**
 * How long after its beat begins the readout stops moving, in seconds: the
 * latest a sample leaves, a change of words ends, or the height has counted.
 */
const SETTLED = Math.max(PACE.clip, PACE.front, PACE.ring, SWAP.in + SWAP.out)

/**
 * The words under the figure on the clipping's beats, naming how many samples
 * the clipping keeps.
 */
const keptWords = (count: number): string => `clipped at two spreads, ${count} kept`

/**
 * How many of the `kept` samples `state` ends on are still standing `since`
 * seconds into its beat, those it takes away going at their own moments.
 */
const left = (state: State, kept: number, since: number): number =>
  kept + state.leaving.length - bisectRight(state.leaving, since)

/**
 * A text written from a whole number, written again only when the number
 * changes.
 */
function memo(format: (value: number) => string): (value: number) => string {
  let [held, text] = [Number.NaN, '']
  return value => value === held ? text : text = format(held = value)
}

/**
 * The height above the ellipsoid in meters to three places, with its minus
 * sign set as one.
 */
const metersText = (meters: number): string => `${meters < 0 ? '−' : ''}${Math.abs(meters).toFixed(3)} m`

/**
 * Writes through `write` a change of words from `then` to `now`, `since`
 * seconds into the beat: the old going out and then the new coming in, as
 * `SWAP` times them.
 */
function swap(
  write : (text: string, strength: number) => void,
  now   : string,
  then  : string,
  since : number
): void {
  if (since >= SWAP.out + SWAP.in || now === then) write(now, 1)
  else if (since < SWAP.out) write(then, 1 - cubicOut(since / SWAP.out))
  else write(now, cubicOut((since - SWAP.out) / SWAP.in))
}

/**
 * The last reduction's uncertainties as bars on the last beat, each to scale
 * with its figure beside it, rising in one after another.
 */
function uncertainties(sc: Scene, final: pass.Reduced): void {
  const rows  = sc.g()
  const parts = [
    ['Spread', final.spread], ['Bootstrap', final.bootstrap], ['Analytic', final.analytic],
    ['SWOT', final.swot]
  ] as const
  parts.forEach(([name, meters], k) => {
    const row   = sc.g({}, rows)
    const cy    = 690 + k * 36
    const width = Math.max(3, (meters ?? 0) * 4200)
    const cls   = k ? 'tk-six-bar' : 'tk-six-bar tk-six-spread'
    sc.text(640, cy + 8, name, 'tk-label', {}, row)
    sc.el('rect', { class: cls, height: 14, rx: 7, width, x: 810, y: cy - 7 }, row)
    sc.text(810 + width + 14, cy + 8, pass.centimeters(meters), 'tk-mono tk-is-water', {}, row)
    row.style.transitionDelay = `${k * 120}ms`
    sc.at(5, row, 'rise')
  })
}

/**
 * Writes `text` into `node` only when it changes, and its strength only when
 * that moves, leaving full strength to the sheet.
 */
function writer(node: SVGTextElement): (text: string, strength: number) => void {
  let [said, shown] = ['', Number.NaN]
  return (text, strength) => {
    if (text !== said) node.textContent = said = text
    if (strength !== shown) opacityTo(node, shown = strength)
  }
}

/**
 * The readout: one figure that tells the story, the count of samples narrowing
 * on the first three beats and then the height they give, its words under it,
 * and on the last beat the uncertainties as bars. The counts follow the cells
 * as each leaves the map, the height counts to the clipped one, and where a
 * beat changes what the figure or its words say, the old fades out and the new
 * fades in, so nothing on the readout jumps.
 */
export function readout(sc: Scene, reductions: readonly State[], x: number, y: number): void {
  const words = [
    'samples within 10 km of the gauge', 'samples within 5 km', 'usable, a kilometer off the coast',
    'the median, above the ellipsoid', keptWords(reductions[4]!.red.count),
    keptWords(reductions[5]!.red.count)
  ]
  const figure = sc.text(x, y, '', 'tk-title tk-end text-ink')
  const label  = sc.text(x, y + 44, '', 'tk-small tk-end')
  uncertainties(sc, reductions.at(-1)!.red)
  const [writeFigure, writeLabel]         = [writer(figure), writer(label)]
  const [countText, heightText, keptText] = [
    memo(value => COUNT.format(value)), memo(mm => metersText(mm / 1000)), memo(keptWords)
  ]
  const figureAt = (beat: number, since: number): string => {
    const state = reductions[beat]!
    if (beat <= 2) return countText(left(state, beat <= 1 ? state.within.size : state.usable.size, since))
    const previous = reductions[beat - 1]!.red.height
    const height   = beat === 3
      ? state.red.height
      : lerp(previous, state.red.height, smoothstep(since / PACE.clip))
    return heightText(Math.round(1000 * height))
  }
  const labelAt = (beat: number, since: number): string => beat === 4
    ? keptText(left(reductions[4]!, reductions[4]!.red.count, since))
    : words[beat]!
  sc.tick(s => {
    const beat  = Math.max(0, s.beat)
    const since = s.p(beat, SETTLED, 0, clamp) * SETTLED
    const said  = figureAt(beat, since)
    swap(writeFigure, said, beat === 3 ? figureAt(2, SETTLED) : said, since)
    swap(writeLabel, labelAt(beat, since), labelAt(Math.max(0, beat - 1), SETTLED), since)
  })
}
