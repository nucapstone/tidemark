import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import { PACKS, tarsOf }        from '../../../docs/.vitepress/lib/config/clone.ts'
import { FETCHED, RUNS }        from '../../../docs/.vitepress/lib/shared/data/clone.ts'
import { HOLDINGS, PUBLISHERS } from '../../../docs/.vitepress/lib/shared/data/holdings.ts'
import { repoRoot }             from '../../../docs/.vitepress/lib/shared/site/paths.ts'
import { cloned }               from '../common/front/front.ts'

/**
 * How VitePress opens a code block it renders, meaning the language it names,
 * the direction it sets the code in, the copy button its own click handler
 * finds, and the label beside it.
 */
const COPYABLE = /^<div class="language-bash" dir="ltr"><button [^>]*class="copy"><\/button><span class="lang">/u

/**
 * The words of a rendered block, its highlighting's markup left out.
 */
const wordsOf = (rendered: string): string => rendered.replaceAll(/<[^>]+>/gu, '')

/**
 * The pack a file of a release belongs to, its cycle and piece numbers left off.
 */
const packOf = (asset: string): string => asset.replace(/(?:-\d+)?\.tar\.zst(?:\.\d+)?$/u, '')

describe('the commands the figure of a fresh clone shows', () => {
  it.each([...RUNS])(
    'renders the commands for %s as the site renders a code block, one per line',
    (key, runs) => {
      expect(cloned.blocks[key]).toMatch(COPYABLE)
      expect(wordsOf(cloned.blocks[key]!)).toContain(runs.join('\n'))
    })

  it('renders a block for every kind of data and every service, and none besides', () => {
    expect(Object.keys(cloned.blocks).toSorted()).toStrictEqual([...HOLDINGS, ...PUBLISHERS].map(one => one.key).toSorted())
  })
})

describe('the tars a fresh clone unpacks', () => {
  it('reads every tar the package pins, in the order the services stand, then those no service builds', () => {
    const file    = `${repoRoot(import.meta.url)}/src/tidemark/sources/swot/manifests/packs.json`
    const assets  = Object.keys((JSON.parse(fs.readFileSync(file, 'utf8')) as { assets: object }).assets)
    const pinned  = new Set(assets.filter(asset => asset.includes('.tar.zst')).map(packOf))
    const packs   = Object.keys(PACKS).filter(pack => pinned.has(pack))
    const built   = [...PUBLISHERS.map(publisher => publisher.key), null].flatMap(service =>
      packs.filter(pack => PACKS[pack]!.from === service).map(pack => [service, pack]))
    const tars    = new Map(cloned.tars.map(tar => [packOf(tar.asset), tar.from]))
    expect([[...tars].map(([pack, from]) => [from, pack]), tars.size]).toStrictEqual([built, pinned.size])
  })

  it('fills the place of the service it is built from, and none for a tar no service builds', () => {
    const tars  = tarsOf(['coops.tar.zst', 'coops-predictions.tar.zst', 'geoid.tar.zst'])
    const place = FETCHED.find(holding => holding.built.includes('CO-OPS'))!.key
    expect(tars.map(tar => [tar.name, tar.from, tar.place])).toStrictEqual([
      ['NOAA stations', 'CO-OPS', place],
      ['NOAA predictions', 'CO-OPS', place],
      ['GEOID18', null, null]
    ])
  })

})

describe('the tars a release names', () => {
  it('sets a service’s tars in the order `PACKS` names them, whatever order the package pins them in', () => {
    expect(tarsOf(['usgs.tar.zst', 'coops-predictions.tar.zst', 'swot-expert.tar.zst', 'coops.tar.zst']).map(tar => tar.name))
      .toStrictEqual(['NOAA stations', 'NOAA predictions', 'USGS gauges', 'Level 2 Expert'])
  })

  it('counts the pieces of one tar once, and leaves out a file that is no tar', () => {
    expect(tarsOf(['NOTICE.md', 'coast.tar.zst.1', 'coast.tar.zst.2']))
      .toStrictEqual([{ asset: 'coast.tar.zst', from: null, name: 'coastline', place: null, tars: 1 }])
  })

  it('sets a pack’s manifest ahead of one run of its cycles, counted once each', () => {
    const assets = [
      'swot-expert.tar.zst', 'swot-expert-012.tar.zst.1', 'swot-expert-012.tar.zst.2', 'swot-expert-009.tar.zst'
    ]
    expect(tarsOf(assets)).toStrictEqual([
      { asset: 'swot-expert.tar.zst', from: 'PO.DAAC', name: 'Level 2 Expert manifest', place: 'passes', tars: 1 },
      { asset: 'swot-expert-009.tar.zst', from: 'PO.DAAC', name: 'Level 2 Expert cycles', place: 'passes', tars: 2 }
    ])
  })

  it('draws no manifest for a pack whose own tar the release does not name', () => {
    expect(tarsOf(['swot-expert-012.tar.zst', 'swot-expert-013.tar.zst.1']))
      .toStrictEqual([{ asset: 'swot-expert-012.tar.zst', from: 'PO.DAAC', name: 'Level 2 Expert cycles', place: 'passes', tars: 2 }])
  })

  it('names the pack it pins no tar for', () => {
    expect(() => tarsOf(['tides.tar.zst'])).toThrow('packs.json pins tides')
  })
})

