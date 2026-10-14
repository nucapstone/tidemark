import { describe, expect, it } from 'vitest'

import { HOLDINGS, PUBLISHERS } from '../../../lib/shared/holdings.ts'
import * as clone               from '../../../lib/shared/sources/clone.ts'

/**
 * The command a reader clones the repository with, as a step names it.
 */
const CLONING = 'git clone https://example.org/tidemark.git'

describe('the sides of the comparison', () => {
  it('sets out a side for every side a kind of data serves, the gauge’s first', () => {
    expect(clone.CHAINS.map(chain => chain.side)).toStrictEqual([...new Set(HOLDINGS.map(holding => holding.side))])
  })

  it.each(clone.CHAINS.map(chain => [chain.side, chain] as const))('sets the %s side’s fetched data ahead of what it ships', (_, chain) => {
    expect(chain.holdings.map(holding => holding.ships)).toStrictEqual(chain.holdings.map(holding => holding.ships).toSorted())
  })

  it('wires every service to exactly one side', () => {
    expect(clone.CHAINS.flatMap(chain => chain.publishers.map(publisher => publisher.key)).toSorted())
      .toStrictEqual(PUBLISHERS.map(publisher => publisher.key).toSorted())
  })

  it.each([
    ['catalog', 'gauge'], ['series', 'gauge'], ['samples', 'satellite'], ['schedule', 'satellite'],
    ['ERDDAP', 'gauge'], ['CO-OPS', 'gauge'], ['Hohonu', 'gauge'], ['PO.DAAC', 'satellite']
  ])(
    'stands %s on the %s side',
    (key, side) => {
      expect(clone.sideOf(key)).toBe(side)
    })
})

describe('what a service feeds', () => {
  it.each([
    { key: 'ERDDAP',  said: 'A fetch reads each gauge\'s series from it, and a rebuild of the station catalog reads it.' },
    { key: 'CO-OPS',  said: 'A fetch reads each gauge\'s series from it, and a rebuild of the station catalog reads it.' },
    { key: 'Hohonu',  said: 'A rebuild of the station catalog reads it.' },
    { key: 'PO.DAAC', said: 'A fetch reads the SWOT samples from it.' }
  ])('says what $key feeds as “$said”', ({ key, said }) => {
    expect(clone.feeds(PUBLISHERS.find(publisher => publisher.key === key)!)).toBe(said)
  })

  it.each([
    { key: 'ERDDAP', runs: ['mise run data:fetch:gauges'] },
    { key: 'CO-OPS', runs: ['mise run data:fetch:gauges'] },
    { key: 'Hohonu', runs: ['mise run data:catalog -- --check'] }
  ])('runs the fetch of the data fetched from $key, or the check of what is built from it', ({ key, runs }) => {
    expect(clone.runsOf(PUBLISHERS.find(publisher => publisher.key === key)!)).toStrictEqual(runs)
  })
})

describe('the steps that fill a fresh clone', () => {
  const steps = clone.stepsOf(CLONING)

  it('opens on cloning, which holds nothing a fetch writes', () => {
    expect(steps[0]).toMatchObject({ holds: [], runs: [CLONING], title: 'Clone' })
  })

  it('names what the clone ships on its first step', () => {
    expect(steps[0]!.fills).toBe('Ships the station catalog and the pass schedule')
  })

  it('takes one step for each fetch, in the order a reader runs them, each holding what every fetch before it wrote', () => {
    expect(steps.slice(1).map(step => step.holds)).toStrictEqual(clone.FETCHED.map((_, index) => clone.FETCHED.slice(0, index + 1).map(one => one.key)))
  })

  it.each(clone.FETCHED.map(holding => [holding.key, holding] as const))('names the step that fetches %s and says where it fills', (key, holding) => {
    expect(steps.find(step => step.holds.at(-1) === key)).toMatchObject({
      fills : expect.stringContaining(`\`${holding.place}\``),
      runs  : holding.runs,
      title : clone.CLONE.steps[key]
    })
  })

  it('names a step for every kind of data a fetch writes, and none besides', () => {
    expect(Object.keys(clone.CLONE.steps).toSorted()).toStrictEqual(clone.FETCHED.map(holding => holding.key).toSorted())
  })
})
