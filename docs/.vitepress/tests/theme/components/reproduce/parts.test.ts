// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { computed, h, ref } from 'vue'

import type { Replayable } from '../../../../lib/shared/sandbox/schemas.ts'
import { Costs, Releases } from '../../../../theme/components/reproduce/parts.tsx'
import { FRAME, after }    from '../../../common/harness/mounting.ts'
import { test }            from '../../../common/kit/menu.ts'

/**
 * The releases a replay rebuilds, newest first, across two series.
 */
const REPLAYABLE: readonly Replayable[] = [
  { bytes: 5.4e9,  published: '2026-11-21T22:10:00Z', tag: '1.4.0' },
  { bytes: 5.28e9, published: '2026-11-07T20:38:35Z', tag: '1.2.0' },
  { bytes: 3.67e9, published: '2026-10-24T05:40:41Z', tag: '1.0.0' },
  { bytes: 2.9e9,  published: '2026-10-15T21:26:57Z', tag: '0.4.0' }
]

/**
 * The release picker on the page beside the download the pick sets, with the
 * newest picked.
 */
function picker() {
  const tag    = ref(REPLAYABLE[0]!.tag)
  const picked = { release: computed(() => REPLAYABLE.find(release => release.tag === tag.value)!), tag }
  const shown  = mount({
    render: () => h('div', [h(Releases, { picked, replayable: REPLAYABLE }), h(Costs, { picked })])
  }, { attachTo: document.body })
  const list   = shown.find('.tm-menu-list')
  return {
    chip  : shown.find('.tm-menu-chip'),
    list,
    press : (key: string) => list.trigger('keydown', { key }),
    shown,
    tag
  }
}

describe('the release picker', () => {
  test('sets its caption beside one menu rather than a chip per release', () => {
    const { shown } = picker()
    expect([
      shown.find('span.caps').text(),
      shown.findAll('.tm-menu-chip').length,
      shown.find('[role=radio]').exists()
    ]).toStrictEqual(['Release to replay', 1, false])
  })

  test('names the release picked on its chip, its tag over its day and its size, the newest marked', () => {
    const { chip } = picker()
    expect([chip.find('.tm-menu-title').text(), chip.find('.tm-menu-detail').text()])
      .toStrictEqual(['1.4.0', 'Newest · Nov 21 · 5.4 GB'])
  })

  test('lists every release newest first under its series, each tag over its day and size', () => {
    const { list } = picker()
    expect(list.findAll('[role=group]').map(group => [
      group.find('.tm-menu-group').text(),
      group.findAll('.tm-menu-option')
        .map(row => [row.find('.tm-menu-title').text(), row.find('.tm-menu-detail').text()])
    ])).toStrictEqual([
      [
        'Releases 1.x',
        [['1.4.0', 'Newest · Nov 21 · 5.4 GB'], ['1.2.0', 'Nov 7 · 5.3 GB'], ['1.0.0', 'Oct 24 · 3.7 GB']]
      ],
      ['Releases 0.x', [['0.4.0', 'Oct 15 · 2.9 GB']]]
    ])
  })

  test('marks the newest release with a filled disk and every other with a ring', () => {
    const { list } = picker()
    expect(list.findAll('.tm-menu-mark circle').map(mark => mark.attributes('fill')))
      .toStrictEqual(['currentColor', 'none', 'none', 'none'])
  })

  test('labels its chip and its list for a screen reader', () => {
    const { chip, list } = picker()
    expect([chip.attributes('aria-label'), list.attributes('aria-label'), list.attributes('role')])
      .toStrictEqual(['Release 1.4.0, Release to replay', 'Release to replay', 'listbox'])
  })
})

describe('picking a release', () => {
  test('writes the release a press picks, and its download beside it', async () => {
    const { chip, list, shown, tag } = picker()
    await chip.trigger('click')
    await list.findAll('.tm-menu-option')[2]!.trigger('click')
    expect([tag.value, chip.find('.tm-menu-detail').text(), shown.text()])
      .toStrictEqual(['1.0.0', 'Oct 24 · 3.7 GB', expect.stringContaining('About 3.7 GB to download')])
  })

  test.each(['Enter', ' '])('writes the release the keys reach on %j, closing onto the chip', async key => {
    const { chip, press, tag } = picker()
    await chip.trigger('click')
    await press('ArrowDown')
    await press(key)
    await after(FRAME)
    expect([tag.value, chip.find('.tm-menu-title').text(), document.activeElement]).toStrictEqual([
      '1.2.0', '1.2.0', chip.element
    ])
  })
})
