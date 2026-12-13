// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, it }   from 'vitest'

import { type Tar, Unpacking } from '../../../../docs/.vitepress/lib/shared/data/unpack.ts'
import { Strip }               from '../../../../docs/.vitepress/theme/shared/strip.tsx'

/**
 * A release of one gauge tar, a manifest and a run of three cycles for the
 * passes, and one tar no place holds.
 */
const TARS: readonly Tar[] = [
  { asset: 'coops.tar.zst', from: 'CO-OPS', name: 'NOAA stations', place: 'series', tars: 1 },
  { asset: 'swot.tar.zst', from: 'PO.DAAC', name: 'Level 2 manifest', place: 'passes', tars: 1 },
  { asset: 'swot-1.tar.zst', from: 'PO.DAAC', name: 'Level 2 cycles', place: 'passes', tars: 3 },
  { asset: 'geoid.tar.zst', from: null, name: 'GEOID18', place: null, tars: 1 }
]

/**
 * The unpack of `TARS`, whose run of cycles starts on beat 2 and ends on beat 8.
 */
const unpacking = new Unpacking(TARS)

/**
 * The strip of `TARS` at `beat`, each tar a press.
 */
const stripped = (beat: number): VueWrapper =>
  mount(Strip, { props: { beat, name: 'Release', pick: () => {}, unpacking } })

/**
 * The run of cycle tars in a strip.
 */
const runOf = (strip: VueWrapper) => strip.get('button[title="swot-1.tar.zst"]')

describe('a run of cycle tars in the strip', () => {
  it('carries the count of the cycles it stands for', () => {
    expect(runOf(stripped(0)).text()).toBe('Level 2 cycles× 3')
  })

  it.each([[2, false], [5, true], [8, false]])('fills along its foot at beat %i only while partway: %s', (beat, filling) => {
    expect(runOf(stripped(beat)).find('[style*="scaleX"]').exists()).toBe(filling)
  })
})

describe('each tar’s press', () => {
  it('takes its name from the words it shows, so a run’s count stays in it', () => {
    const masking = stripped(0)
      .findAll('button[aria-label], button[aria-labelledby], button [aria-hidden]')
      .map(one => one.html())
    expect(masking).toStrictEqual([])
  })
})

describe('the rows of the strip', () => {
  it('sets one row for each service, named as the figure names it and in its side’s hue, then the tars no service builds', () => {
    const rows = stripped(0).findAll('[data-side]').map(row =>
      [row.get('span').text(), row.attributes('data-side'), row.findAll('button').length])
    expect(rows).toStrictEqual([['CO-OPS', 'gauge', 1], ['PO.DAAC', 'satellite', 2], ['Off the shelf', 'none', 1]])
  })
})
