import { describe, expect, it } from 'vitest'

import { HOLDINGS, PUBLISHERS } from '../../../../docs/.vitepress/lib/shared/data/holdings.ts'
import * as clone               from '../../../../docs/.vitepress/lib/shared/data/clone.ts'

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
    ['catalog', 'gauge'], ['series', 'gauge'], ['passes', 'satellite'], ['schedule', 'satellite'],
    ['ERDDAP', 'gauge'], ['CO-OPS', 'gauge'], ['USGS', 'gauge'], ['PO.DAAC', 'satellite']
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
    { key: 'USGS',    said: 'A fetch reads each gauge\'s series from it, and a rebuild of the station catalog reads it.' },
    { key: 'PO.DAAC', said: 'A fetch reads the SWOT passes from it.' },
    { key: 'AVISO',   said: 'A fetch reads the SWOT passes from it.' }
  ])('says what $key feeds as “$said”', ({ key, said }) => {
    expect(clone.feeds(PUBLISHERS.find(publisher => publisher.key === key)!)).toBe(said)
  })
})
