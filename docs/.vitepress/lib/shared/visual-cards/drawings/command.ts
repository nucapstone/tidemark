import commands                             from '../../../rendered/commands.json' with { type: 'json' }
import { SENTENCES, TABS }                  from '../../command/sentences.ts'
import { figures }                          from '../../common/listed.ts'
import * as svg                             from '@tidemark/kit/drawing'
import { mix }                              from '../../preview/elements.ts'
import { type Context, type Drawing, tile } from '../frame/kit.ts'

type Piece = string | { blank?: string, flag?: string, lead?: string, off?: string, on?: string }

/**
 * The subcommand the panel opens on, its sentence as it reads with every
 * switch off, and the task running it.
 */
const FIRST    = TABS[0]!.subcommand
const SENTENCE = (SENTENCES[FIRST] as readonly Piece[]).map(piece => typeof piece === 'string' ? piece
  : piece.lead ?? (piece.flag ? piece.off ?? '' : piece.blank ?? '')).join('').replaceAll('`', '')
const TASK     = commands.subcommands.find(one => one.name === FIRST)?.task?.name
/**
 * The panel's padding, its title bar, the row of tabs beneath it, and the foot
 * holding the task.
 */
const PAD      = 28
const BAR      = 46
const TABS_ROW = 58
const FOOT     = 64

/**
 * The color the panel gives a tab's hue on a card.
 */
const hueOf = ({ pen }: Context, hue: string): string =>
  ({ apricot: pen.pass, celadon: pen.gauge, seacaller: pen.pulse, ube: pen.solve } as Record<string, string>)[hue] ?? pen.ink

/**
 * The panel open at its first tab: its title bar, the tabs with the first
 * underlined in its hue, the prompt with the subcommand typed and the cursor
 * after it, the sentence the subcommand completes, and the task running it in
 * the foot, the prompt and the sentence centered between the tabs and the foot.
 */
function panel([x, y, w, h]: svg.Box, context: Context): string {
  const { letters: { caps, said, setting, widthOf }, pen } = context
  const hue    = hueOf(context, TABS[0]!.hue)
  const ty     = y + BAR + 36
  let tx       = x + PAD
  const tabs   = TABS.map((one, k) => {
    const name = one.subcommand.replace('tidemark ', '')
    const made = svg.circle([tx + 5, ty - 5], 5, { fill: hueOf(context, one.hue) })
      + said(name, [tx + 18, ty], k === 0 ? pen.ink : pen.quiet, 16, 'numerals')
      + (k === 0 ? svg.el('path', {
        'd'              : svg.level(ty + 17, tx - 2, tx + 18 + widthOf(name, 'numerals', 16) + 2),
        'stroke'         : hue,
        'stroke-linecap' : 'round',
        'stroke-width'   : 3
      }) : '')
    tx += 18 + widthOf(name, 'numerals', 16) + 30
    return made
  })
  const ruled  = y + BAR + TABS_ROW
  const footed = y + h - FOOT
  const typed  = 24
  const set    = setting(SENTENCE, 'title', { max: 76, min: 34, most: 2, width: w - PAD * 2 })
  const lead   = set.size * 1.06
  const prompt = ruled + (footed - ruled - (typed + 34 + set.size * 0.74 + lead * (set.lines.length - 1))) / 2 + typed * 0.78
  const first  = prompt + 34 + set.size * 0.74
  const after  = x + PAD + typed * 1.15 + widthOf(FIRST, 'numerals', typed)
  return [
    tile([x, y, w, h], pen.tile, pen.faint, 14),
    svg.el('path', { d: svg.level(y + BAR, x, x + w), stroke: pen.faint }),
    ...[0, 1, 2].map(k => svg.circle([x + PAD + k * 19, y + BAR / 2], 6, { fill: pen.faint })),
    said('tidemark', [x + w / 2, y + BAR / 2 + 5], pen.quiet, 15, 'numerals', 'middle'),
    ...tabs,
    svg.el('path', { d: svg.level(ruled, x + 14, x + w - 14), stroke: pen.faint }),
    said('$', [x + PAD, prompt], pen.pulse, typed, 'numerals'),
    said(FIRST, [x + PAD + typed * 1.15, prompt], pen.ink, typed, 'numerals'),
    svg.el('rect', { fill: pen.ink, height: typed * 1.05, opacity: 0.8, width: typed * 0.52, x: after + 6, y: prompt - typed * 0.85 }),
    ...set.lines.map((line, k) => said(line, [x + PAD, first + lead * k], pen.ink, set.size, 'title')),
    ...TASK ? [
      svg.el('path', { d: svg.level(footed, x + 14, x + w - 14), stroke: pen.faint }),
      tile([x + PAD, footed + (FOOT - 28) / 2, 62, 28], 'none', pen.quiet, 5),
      caps('Task', [x + PAD + 31, footed + FOOT / 2 + 5], pen.quiet, { anchor: 'middle', size: 13 }),
      said(`mise run ${TASK}`, [x + PAD + 80, footed + FOOT / 2 + 6], pen.ink, 17, 'numerals')
    ] : []
  ].join('')
}

/**
 * Running a Subcommand as the panel's tabs one behind another, from a fresh
 * clone to a run, the first in front and open, each behind it stepped up and
 * to the right, its title bar holding its subcommand and its hue.
 */
export const command: Drawing = ([x, y, w, h], context) => {
  const { ground, letters: { said }, pen } = context
  const step   = [24, 30] as const
  const behind = TABS.length - 1
  const front: svg.Box = [x, y + step[1] * behind, w - step[0] * behind, h - step[1] * behind]
  const backs  = TABS.slice(1).map((one, k) => {
    const depth = k + 1
    const [bx, by, bw, bh] = [front[0] + step[0] * depth, front[1] - step[1] * depth, front[2], front[3]]
    const hue   = hueOf(context, one.hue)
    const shade = mix(pen.tile, ground, 1 - depth * 0.18)
    return tile([bx, by, bw, bh], shade, pen.faint, 14)
      + svg.circle([bx + PAD + 5, by + 15], 5, { fill: hue })
      + said(one.subcommand, [bx + PAD + 18, by + 20], mix(pen.quiet, shade, 1 - depth * 0.12), 15, 'numerals')
      + said(figures(depth + 1), [bx + bw - PAD, by + 20], hue, 15, 'numerals', 'end')
  })
  return [...backs.toReversed(), panel(front, context)].join('')
}
