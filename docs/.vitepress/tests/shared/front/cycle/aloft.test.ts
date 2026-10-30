import { describe, expect, it } from 'vitest'

import { type Aloft, type Lit, PLAYHEADS, swept } from '../../../../lib/shared/front/cycle/aloft.ts'
import { Cycle }                                  from '../../../../lib/shared/front/cycle/cycle.ts'
import { Layout }                                 from '../../../../lib/shared/front/cycle/layout.ts'
import { Network }                                from '../../../../lib/shared/front/cycle/network.ts'
import { SETTLING }                               from '../../../../lib/shared/front/cycle/schemas.ts'
import * as markup                                from '../../../common/harness/markup.ts'

const NETWORK                      = new Network()
const { fan, rings }               = SETTLING
const [FIRST, LAST, WIDEST]        = [NETWORK.flights[0]!, NETWORK.flights.at(-1)!, NETWORK.widest]
const { builds: KEPT, inked: LIT } = PLAYHEADS
const { lit }                      = LIT.craft
/**
 * Each way a pass flies, beside whether it flies north.
 */
const WAYS                         = [['north', true], ['south', false]] as const

type Node = ReturnType<typeof markup.partOf>

/**
 * The elements `node` holds directly.
 */
const inside = (node: Node): Node[] => node.children.filter(child => 'tag' in child) as Node[]

/**
 * The opacity of each of `nodes` carrying `part`, once each.
 */
const opacities = (nodes: readonly Node[], part: string): Set<number> =>
  new Set(nodes.filter(node => markup.attributeOf(node, 'class') === part)
    .map(node => Number(markup.attributeOf(node, 'opacity'))))

/**
 * Each share of `shown` rounded past the drift of adding a day and taking it
 * away.
 */
const rounded = (shown: Lit | undefined): Lit | undefined =>
  shown && { edges: round(shown.edges), wash: round(shown.wash) }
const round   = (share: number): number => Number(share.toFixed(6))

/**
 * How the widest pass's half swaths stand lit `off` days after it flies on lap
 * `lap`, as `playhead` lights them.
 */
const at = (off: number, playhead = LIT, lap = 1): Lit | undefined =>
  rounded(playhead.lit(new Cycle(NETWORK, WIDEST.day + off, lap), WIDEST, SETTLING))

describe('how a pass’s half swaths stand lit', () => {
  it.each([['inked', LIT], ['builds', KEPT]] as const)('lights the %s swaths, rising as lines set off', (_, head) => {
    expect([at(-fan.lead, head), at(lit.rise / 2 - fan.lead, head), at(fan.spread / 2, head)])
      .toStrictEqual([undefined, { edges: 0.5, wash: 0.5 }, { edges: 1, wash: 1 }])
  })

  it('fades them whole once the pass’s last ring has landed', () => {
    expect([at(fan.spread + lit.fade / 2), at(fan.spread + lit.fade)])
      .toStrictEqual([{ edges: 0.5, wash: 0.5 }, undefined])
  })

  it('fades the edges of kept swaths whole and holds the area between at its kept share', () => {
    expect(at(fan.spread + lit.fade + 3, KEPT)).toStrictEqual({ edges: 0, wash: lit.kept })
  })

  it('carries kept swaths off with the rings as the cycle closes, and keeps none from the lap before', () => {
    const closing = KEPT.lit(new Cycle(NETWORK, NETWORK.length - rings.leave / 2), WIDEST, SETTLING)
    const next    = new Cycle(NETWORK, 0.01, 2)
    expect([rounded(closing)?.wash, KEPT.lit(next, LAST, SETTLING), LIT.lit(next, LAST, SETTLING)?.wash])
      .toStrictEqual([round(lit.kept / 2), undefined, 1])
  })

  it('reads every pass as kept on the opening lap, lighting none that are not kept', () => {
    expect([at(0, KEPT, 0), at(0, LIT, 0)]).toStrictEqual([{ edges: 0, wash: lit.kept }, undefined])
  })
})

describe('a pass’s half swaths over the part of the plate a drawing shows', () => {
  const shown = { height: NETWORK.plate.height, top: 0 }

  it.each(WAYS)('runs both half swaths of a %s pass from top to foot', (way, north) => {
    const flight = NETWORK.flights.find(one => one.north === north)!
    const spans  = swept(flight, NETWORK.plate, shown)
      .map(({ wash }) => markup.numbersOf(wash).filter((_, index) => index % 2 === 1))
      .map(downs => [Math.min(...downs), Math.max(...downs)])
    expect([flight.way, spans]).toStrictEqual([way, [[0, shown.height], [0, shown.height]]])
  })

  it('draws neither half swath where the part a drawing shows lies wholly past the swaths', () => {
    expect(swept(WIDEST, NETWORK.plate, { height: shown.height, top: 10 * shown.height })).toStrictEqual([])
  })

  it('draws both half swaths as their edges beside the area between', () => {
    const halves = swept(WIDEST, NETWORK.plate, shown)
    expect(halves.map(({ edges, wash }) => [wash.endsWith('Z'), edges.includes('Z')]))
      .toStrictEqual([[true, false], [true, false]])
  })
})

describe('the half swaths a playhead lights on the plate', () => {
  const layout = new Layout(NETWORK.plate)

  /**
   * Every element `playhead` lays on the plate at the moment `cycle`.
   */
  const held = (playhead: Aloft, cycle: Cycle): ReturnType<typeof markup.elementsIn> =>
    markup.elementsIn(playhead.swaths(NETWORK, layout.shown, cycle, SETTLING))

  it('lights each pass across the whole window as it stands lit, under its way and the paint', () => {
    const cycle   = new Cycle(NETWORK, FIRST.day + fan.spread / 2)
    const [paint] = held(LIT, cycle)
    const [first] = inside(paint!.node)
    const parts   = inside(first!)
    const downs   = parts.filter(node => markup.attributeOf(node, 'class') === 'tm-cycle-light')
      .flatMap(wash => markup.numbersOf(markup.attributeOf(wash, 'd')).filter((_, index) => index % 2 === 1))
    const shown   = LIT.lit(cycle, FIRST, SETTLING)!
    expect([markup.attributeOf(paint!.node, 'class'), markup.attributeOf(first!, 'class')])
      .toStrictEqual(['tm-cycle-inked', `tm-cycle-${FIRST.way}`])
    const [washes, edges] = [opacities(parts, 'tm-cycle-light'), opacities(parts, 'tm-cycle-edge')]
    expect([Math.min(...downs), Math.max(...downs), washes, edges])
      .toStrictEqual([0, NETWORK.plate.height, new Set([shown.wash]), new Set([shown.edges])])
  })

  it('keeps every pass of kept swaths lit at its kept share while nothing moves, with no edge', () => {
    const [paint] = held(KEPT, new Cycle(NETWORK, 0, 0))
    const passes  = inside(paint!.node)
    const parts   = passes.flatMap(inside)
    expect([passes.length, opacities(parts, 'tm-cycle-light'), opacities(parts, 'tm-cycle-edge')])
      .toStrictEqual([NETWORK.flights.length, new Set([lit.kept]), new Set([0])])
  })
})
