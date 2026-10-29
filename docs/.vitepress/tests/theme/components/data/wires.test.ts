// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { CHAINS }      from '../../../../lib/shared/data/clone.ts'
import { fed, traced } from '../../../../theme/components/data/wires.ts'
import type { Box }    from '../../../../theme/components/data/wires.ts'

/**
 * Where each node of a laid-out clone stands on its stage, under the selector
 * the wires find it by: the services in a row along the top, the chips of each
 * side in one row beneath its instrument, and the places in a row on the shelf.
 */
const LAID: Readonly<Record<string, DOMRect>> = {
  '.tm-clone-shelf'                                          : new DOMRect(0, 300, 600, 400),
  '.tm-clone-tile[data-node="catalog"]'                      : new DOMRect(150, 320, 100, 120),
  '.tm-clone-tile[data-node="passes"]'                       : new DOMRect(300, 320, 100, 120),
  '.tm-clone-tile[data-node="passes"] .tm-clone-well'        : new DOMRect(310, 330, 80, 40),
  '.tm-clone-tile[data-node="schedule"]'                     : new DOMRect(450, 320, 100, 120),
  '.tm-clone-tile[data-node="series"]'                       : new DOMRect(0, 320, 100, 120),
  '.tm-clone-top[data-side="gauge"] .tm-clone-chips'         : new DOMRect(0, 160, 280, 40),
  '.tm-clone-top[data-side="satellite"] .tm-clone-chips'     : new DOMRect(300, 160, 280, 40),
  '[data-instrument="gauge"]'                                : new DOMRect(0, 0, 200, 100),
  '[data-instrument="satellite"]'                            : new DOMRect(300, 0, 200, 100),
  '[data-node="AVISO"]'                                      : new DOMRect(480, 200, 60, 20),
  '[data-node="CO-OPS"]'                                     : new DOMRect(100, 200, 60, 20),
  '[data-node="ERDDAP"]'                                     : new DOMRect(20, 200, 60, 20),
  '[data-node="Hohonu"]'                                     : new DOMRect(180, 200, 60, 20),
  '[data-node="PO.DAAC"]'                                    : new DOMRect(400, 200, 60, 20),
  '[data-node="USGS"]'                                       : new DOMRect(240, 200, 40, 20)
}

/**
 * Finds a node of the clone laid out as `LAID` sets it, where `missing` names
 * every selector the stage has not drawn yet.
 */
const at = (...missing: readonly string[]) => (selector: string): Box =>
  missing.includes(selector) ? null : LAID[selector] ?? null

/**
 * Finds a node of the clone laid out as `LAID` sets it, with its shelf drawn
 * just beneath the chips, so a wire into it runs a short way.
 */
const near = (selector: string): Box => selector === '.tm-clone-shelf' ? new DOMRect(0, 210, 600, 400) : at()(selector)

describe('the wires into a place', () => {
  it('runs one wire from each service down to the tile it feeds, landing on a port', () => {
    expect(fed('passes', at(), false)).toStrictEqual([
      { d: 'M430 220 C430 275, 330 265, 330 320', from: 'PO.DAAC', id: 'passes-PO.DAAC', kind: 'passes', port: [330, 320], side: 'satellite' },
      { d: 'M510 220 C510 275, 370 265, 370 320', from: 'AVISO', id: 'passes-AVISO', kind: 'passes', port: [370, 320], side: 'satellite' }
    ])
  })

  it('spreads the ports of several services across the tile’s top in the order the services stand', () => {
    expect(fed('catalog', at(), false).map(wire => [wire.from, wire.port])).toStrictEqual([
      ['ERDDAP', [180, 320]],
      ['CO-OPS', [193.33333333333334, 320]],
      ['Hohonu', [206.66666666666666, 320]],
      ['USGS', [220, 320]]
    ])
  })

  it('runs a wire from the place a place is built from, meeting it at the middle of that place’s drawing', () => {
    expect(fed('schedule', at(), false)).toStrictEqual([{
      d    : 'M400 350 C414 350, 436 350, 450 350',
      from : 'passes',
      id   : 'schedule-passes',
      kind : 'schedule',
      side : 'satellite'
    }])
  })
})

describe('the wires into a place on a phone', () => {
  it('leaves every wire of a phone’s column from its side’s row of chips to the shelf’s edge, and runs a place’s wire straight down', () => {
    expect(fed('catalog', at(), true).map(wire => wire.port)).toStrictEqual([[200, 300], [200, 300], [200, 300], [200, 300]])
    expect(fed('schedule', at(), true)[0]!.d).toBe('M350 440 L350 320')
  })

  it('bends a short wire at least as far as a wire can bend', () => {
    expect(fed('catalog', near, true)[0]!.d).toBe('M140 200 C140 218, 200 192, 200 210')
  })

  it('draws no wire into a place the stage has not drawn, nor from a service or a place it has not', () => {
    expect([
      fed('series', at('.tm-clone-tile[data-node="series"]'), false),
      fed('passes', at('[data-node="PO.DAAC"]', '[data-node="AVISO"]'), false),
      fed('schedule', at('.tm-clone-tile[data-node="passes"] .tm-clone-well'), false)
    ]).toStrictEqual([[], [], []])
  })
})

describe('the traces from an instrument', () => {
  it.each(CHAINS.map(chain => [chain.side, chain] as const))('runs one trace from the %s side’s instrument to each service it publishes to', (_, chain) => {
    expect(traced(chain, at(), false).map(wire => [wire.from, wire.kind, wire.side]))
      .toStrictEqual(chain.publishers.map(publisher => ['instrument', publisher.key, chain.side]))
  })

  it.each([
    { d: 'M88 44 C88 174, 50 74, 50 200',     side: 'gauge'     },
    { d: 'M400 36 C400 174, 430 66, 430 200', side: 'satellite' }
  ])('leaves the $side side’s instrument where its drawing sends the data from', ({ d, side }) => {
    expect(traced(CHAINS.find(chain => chain.side === side)!, at(), false)[0]!.d).toBe(d)
  })

  it('runs every trace of a phone’s column to its side’s row of chips', () => {
    expect(traced(CHAINS[0]!, at(), true).map(wire => wire.d.split(' ').at(-1))).toStrictEqual(['160', '160', '160', '160'])
  })

  it('draws no trace from an instrument the stage has not drawn, nor to a service it has not', () => {
    expect([traced(CHAINS[0]!, at('[data-instrument="gauge"]'), false), traced(CHAINS[1]!, at('[data-node="PO.DAAC"]', '[data-node="AVISO"]'), false)])
      .toStrictEqual([[], []])
  })
})
