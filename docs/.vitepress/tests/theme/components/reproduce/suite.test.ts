// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick }         from 'vue'

import { data }          from '../../../../theme/components/reproduce/suite.data.ts'
import { SuiteLanes }    from '../../../../theme/components/reproduce/suite.tsx'
import { holding, test } from '../../../common/harness/mounting.ts'

/**
 * How many modules the recorded run holds in the folders under `prefix`.
 */
const held = (prefix: string): number => data.folders
  .filter(({ folder }) => `${folder}/`.startsWith(prefix))
  .reduce((sum, { modules }) => sum + modules.length, 0)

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

  test('lays a lane for each folder under `tests/` out in the order of its path', () => {
    const lanes = mount(SuiteLanes).findAll('.font-numerals.text-ink').map(lane => lane.text())
    expect(lanes).toStrictEqual(lanes.toSorted())
    expect(lanes).toContain('tests/sources')
  })

  test('gathers every module folder beneath a folder under `tests/` into its lane', () => {
    const counted = mount(SuiteLanes).findAll('.w-32').map(mods => Number(mods.text()))
    expect(counted).toContain(held('tests/sources/'))
    expect(counted.reduce((sum, count) => sum + count, 0)).toBe(held('tests/'))
  })
})
