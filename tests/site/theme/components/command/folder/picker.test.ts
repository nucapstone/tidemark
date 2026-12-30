// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick } from 'vue'

import type { Reading } from '../../../../../../docs/.vitepress/lib/shared/command/readings.ts'
import { CommandPicker } from '../../../../../../docs/.vitepress/theme/components/command/folder/picker.tsx'
import { test } from '../../../../common/harness/mounting.ts'

const PLACES: readonly Reading[] = [
  { names: ['Portland'], readings: ['The city on the harbor.'], value: 'portland' },
  { names: ['Bath'], readings: ['The town the ships are built in.'], value: 'bath' },
  { names: ['Machias'], readings: [], value: 'machias' }
]

/**
 * The rows over the three places, with Bath picked, once they have taken the
 * keyboard's focus.
 */
async function opened(props: Record<string, unknown> = {}): Promise<VueWrapper> {
  const rows = mount(CommandPicker, {
    attachTo: document.body,
    props: { help: 'Pick a place.', label: 'Places', picked: ['bath'], readings: PLACES, ...props }
  })
  await nextTick()
  return rows
}

const focused = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset.value

/**
 * The rows over the three places as a search, with Bath and Machias named.
 */
const searched = (): Promise<VueWrapper> => opened({ noun: 'place', picked: ['bath', 'machias'] })

const typed = (rows: VueWrapper, query: string): Promise<void> => rows.find('[role="combobox"]').setValue(query)

const pointed = (rows: VueWrapper): (string | null)[] =>
  (rows.emitted('point') ?? []).map(([value]) => value as string | null)

describe('a menu', () => {
  test('takes the keyboard to the picked row and reads that row at the foot', async () => {
    const rows = await opened()
    expect(focused()).toBe('bath')
    expect(rows.find('p[aria-hidden]').text()).toBe('The town the ships are built in.')
    expect(rows.find('[data-value="bath"]').attributes('aria-selected')).toBe('true')
  })

  test('takes the keyboard to the first row where nothing is picked', async () => {
    await opened({ picked: [] })
    expect(focused()).toBe('portland')
  })

  test('reads the option’s own help at the foot while nothing is picked or pointed at', () => {
    const rows = mount(CommandPicker, {
      props: { help: 'Pick a place.', label: 'Places', picked: [], readings: PLACES }
    })
    expect(rows.find('p[aria-hidden]').text()).toBe('Pick a place.')
  })

  test.for([
    { key: 'ArrowDown', to: 'machias' },
    { key: 'ArrowUp', to: 'portland' },
    { key: 'End', to: 'machias' },
    { key: 'Home', to: 'portland' }
  ])('moves along the rows on $key and points at the row it reaches', async ({ key, to }) => {
    const rows = await opened()
    await rows.find('[data-value="bath"]').trigger('keydown', { key })
    expect(focused()).toBe(to)
    expect(pointed(rows).at(-1)).toBe(to)
  })

  test('points at a row the pointer reaches, and back at the focused row as the pointer leaves', async () => {
    const rows = await opened()
    await rows.find('[data-value="machias"]').trigger('pointerenter')
    expect(rows.find('[data-value="machias"]').attributes('data-pointed')).toBe('')
    await rows.find('[role="listbox"]').trigger('pointerleave')
    expect(pointed(rows).at(-1)).toBe('bath')
  })

  test('picks a row a reader clicks, and ignores a key it holds no meaning for', async () => {
    const rows = await opened()
    await rows.find('[data-value="portland"]').trigger('keydown', { key: 'Enter' })
    await rows.find('[data-value="portland"]').trigger('click')
    expect(rows.emitted('pick')).toStrictEqual([['portland']])
  })
})

describe('a menu of numbers', () => {
  test('marks the value the option rests at, and draws each number its share of the largest', async () => {
    const counts = [4, 8, 32].map(count => ({ names: [String(count)], readings: [], value: String(count) }))
    const rows = await opened({ bars: true, fallback: '8', picked: ['8'], readings: counts })
    expect(
      rows
        .findAll<HTMLElement>('[data-value]')
        .filter(row => row.text().endsWith('default'))
        .map(row => row.element.dataset.value)
    ).toStrictEqual(['8'])
    expect(rows.findAll('[data-value] i').map(bar => (bar.element as HTMLElement).style.width)).toStrictEqual([
      '12.5%',
      '25.0%',
      '100.0%'
    ])
  })

  test('draws numbers spanning more than twelve times over on a logarithmic scale', async () => {
    const meters = [1000, 50_000].map(count => ({ names: [String(count)], readings: [], value: String(count) }))
    const rows = await opened({ bars: true, picked: [], readings: meters })
    expect(rows.findAll('[data-value] i').map(bar => (bar.element as HTMLElement).style.width)).toStrictEqual([
      '15.1%',
      '100.0%'
    ])
  })
})

describe('a search', () => {
  test('takes the keyboard to the search row and counts the words named', async () => {
    const rows = await searched()
    expect(document.activeElement).toBe(rows.find('[role="combobox"]').element)
    expect(rows.find('label > :last-child').text()).toBe('2 named')
    expect(rows.find('[role="listbox"]').attributes('aria-multiselectable')).toBe('true')
  })

  test(
    'narrows the rows to the ones every word typed appears in, pointing at the first and ' + 'marking the words',
    async () => {
      const rows = await searched()
      await typed(rows, 'harbor')
      expect(rows.findAll('[role="option"]').map(row => row.text())).toStrictEqual(['Portland'])
      expect(rows.find('label > :last-child').text()).toBe('1 found')
      expect(pointed(rows).at(-1)).toBe('portland')
      expect(rows.find('[role="combobox"]').attributes('aria-activedescendant')).toMatch(/-portland$/u)
    }
  )

  test('says so where nothing matches, and points at nothing', async () => {
    const rows = await searched()
    await typed(rows, 'boston')
    expect(rows.find('[role="listbox"] p').text()).toBe('No place matches “boston”.')
    expect(pointed(rows).at(-1)).toBeNull()
    await rows.find('[role="combobox"]').trigger('keydown', { key: 'ArrowDown' })
    expect(pointed(rows).at(-1)).toBeNull()
  })

  test('clears the preview once when the pointer leaves or the search loses its last match', async () => {
    const rows = await searched()
    const bath = rows.get('[data-value="bath"]')
    await bath.trigger('pointerenter')
    await bath.trigger('pointermove')
    await bath.trigger('pointerleave')
    expect(pointed(rows)).toStrictEqual(['bath'])
    await rows.get('[role="listbox"]').trigger('pointerleave')
    expect(pointed(rows)).toStrictEqual(['bath', null])
    await typed(rows, 'harbor')
    await typed(rows, 'boston')
    expect(pointed(rows)).toStrictEqual(['bath', null, 'portland', null])
  })
})

describe('the keys in a search', () => {
  test(
    'moves the pointer on the arrows while the caret stays, and names the row pointed at ' + 'on Enter',
    async () => {
      const rows = await searched()
      const query = rows.find('[role="combobox"]')
      await query.trigger('keydown', { key: 'Enter' })
      await query.trigger('keydown', { key: 'ArrowDown' })
      await query.trigger('keydown', { key: 'Home' })
      await query.trigger('keydown', { key: 'ArrowDown' })
      await query.trigger('keydown', { key: 'Enter' })
      expect(document.activeElement).toBe(query.element)
      expect(rows.emitted('pick')).toStrictEqual([['bath']])
    }
  )

  test('drops the last word named on Backspace in an empty search, once per press', async () => {
    const rows = await searched()
    const query = rows.find('[role="combobox"]')
    await query.trigger('keydown', { key: 'Backspace', repeat: true })
    await query.trigger('keydown', { key: 'Backspace' })
    await typed(rows, 'b')
    await query.trigger('keydown', { key: 'Backspace' })
    expect(rows.emitted('pick')).toStrictEqual([['machias']])
  })

  test(
    'keeps the caret in the search row as a row is pressed, and points at nothing as the ' + 'pointer leaves',
    async () => {
      const rows = await searched()
      const pressed = new MouseEvent('mousedown', { cancelable: true })
      rows.find('[data-value="portland"]').element.dispatchEvent(pressed)
      expect(pressed.defaultPrevented).toBe(true)
      await rows.find('[role="listbox"]').trigger('pointerleave')
      expect(pointed(rows).at(-1)).toBeNull()
    }
  )
})
