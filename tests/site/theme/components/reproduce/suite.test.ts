// @vitest-environment happy-dom
import { mount }                                from '@vue/test-utils'
import { describe, expect, onTestFinished, vi } from 'vitest'
import { nextTick }                             from 'vue'

import { data }          from '../../../../../docs/.vitepress/theme/components/reproduce/suite.data.ts'
import { SuiteLanes }    from '../../../../../docs/.vitepress/theme/components/reproduce/suite.tsx'
import { holding, test } from '../../../common/harness/mounting.ts'

/**
 * How many modules the recorded run holds in the folders under `prefix`.
 */
const held = (prefix: string): number => data.folders
  .filter(({ folder }) => `${folder}/`.startsWith(prefix))
  .reduce((sum, { modules }) => sum + modules.length, 0)
/**
 * How many tests the recorded run holds in the folders under `prefix`.
 */
const tested = (prefix: string): number => data.folders
  .filter(({ folder }) => `${folder}/`.startsWith(prefix))
  .reduce((sum, { modules }) => sum + modules.reduce((all, count) => all + count, 0), 0)

describe('the suite’s run', () => {
  test('reads as running until the last module has run', () => {
    const shown = mount(SuiteLanes).text()
    expect(shown).toContain(`0 of ${data.passed.toLocaleString('en-US')} passed`)
    expect(shown).toContain('running')
  })

  test('closes on the tests the recorded run passed once every module has run', async () => {
    await holding()
    const shown = mount(SuiteLanes)
    await nextTick()
    expect(shown.text()).toContain(`${data.passed.toLocaleString('en-US')} passeda block is one module`)
  })

  test('lays a lane for each folder under `tests/py/` out in the order of its path', () => {
    const lanes = mount(SuiteLanes).findAll('.font-numerals.text-ink').map(lane => lane.text())
    expect(lanes).toStrictEqual(lanes.toSorted())
    expect(lanes).toContain('tests/py/sources')
  })

  test('gathers every module folder beneath a folder under `tests/py/` into its lane', () => {
    const counted = mount(SuiteLanes).findAll('.w-32').map(mods => Number(mods.text()))
    expect(counted).toContain(held('tests/py/sources/'))
    expect(counted.reduce((sum, count) => sum + count, 0)).toBe(held('tests/py/'))
  })

  test('draws a block for each module, long as its tests, in the order of its path', () => {
    const blocks = mount(SuiteLanes).findAll('.h-14').map(block => Number((block.element as HTMLElement).style.flexGrow))
    expect(blocks).toStrictEqual(data.folders.flatMap(({ modules }) => modules))
  })

  test('lays each lane out long as the tests its folder holds beside the longest', () => {
    const shown  = mount(SuiteLanes)
    const sums   = shown.findAll('.font-numerals.text-ink').map(name => tested(`${name.text()}/`))
    const widths = shown.findAll('.flex.gap-2').map(fill => (fill.element as HTMLElement).style.width)
    expect(widths).toStrictEqual(sums.map(sum => `${100 * sum / Math.max(...sums)}%`))
  })
})

describe('the suite’s run over a run holding a failed and a skipped test', () => {
  test('closes on the tests a run passed where some of its tests failed or were skipped', async () => {
    vi.resetModules()
    vi.doMock('../../../../../docs/.vitepress/theme/components/reproduce/suite.data.ts', () => ({
      data: {
        folders : [{ failed: 1, folder: 'tests/py/hooks', modules: [2, 2], passed: 2, seconds: 0.5, skipped: 1 }],
        passed  : 2
      }
    }))
    const { SuiteLanes: Lanes } = await import('../../../../../docs/.vitepress/theme/components/reproduce/suite.tsx')
    onTestFinished(() => {
      vi.doUnmock('../../../../../docs/.vitepress/theme/components/reproduce/suite.data.ts')
      vi.resetModules()
    })
    await holding()
    const shown = mount(Lanes)
    await nextTick()
    expect(shown.text()).toContain('2 passeda block is one module')
  })
})
