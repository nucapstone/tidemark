// @vitest-environment happy-dom
import { Menu } from '@tidemark/kit/controls'
import { mount } from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { nextTick } from 'vue'

import { FRAME, after, focusing } from '../../common/harness/mounting.ts'
import { GROUPS, UNPICKED, menu, settled, test } from '../../common/kit/menu.ts'

/**
 * Lays out every option `rows` apart in a list `height` tall, beneath a
 * heading `head` tall, since happy-dom lays out nothing.
 */
function laid(list: HTMLElement, height: number, head = 20, rows = 30): void {
  const options = list.querySelectorAll<HTMLElement>('.tm-menu-option')
  Object.defineProperty(list, 'clientHeight', { value: height })
  Object.defineProperty(list, 'scrollHeight', { value: head + options.length * rows })
  Object.defineProperty(list.querySelector('.tm-menu-group')!, 'offsetHeight', { value: head })
  for (const [at, option] of options.entries()) {
    Object.defineProperty(option, 'offsetTop', { value: head + at * rows })
    Object.defineProperty(option, 'offsetHeight', { value: rows })
  }
}

describe('the chip a menu shows', () => {
  test('names the option picked in its hue, with a title and a detail where the option splits its words', () => {
    const { chip } = menu('clyde')
    expect(chip.find('.tm-menu-title').text()).toBe('Port Clyde')
    expect(chip.find('.tm-menu-detail').text()).toBe('St. George')
    expect(chip.attributes('style')).toBe('--tm-hue: var(--tm-apricot-shown);')
    expect(chip.attributes('aria-label')).toBe('Port Clyde, St. George, pick another gauge')
  })

  test('sets the classes a widget dresses it in on the chip, its name, the panel, and every part dressed', () => {
    const parts = ['detail', 'group', 'mark', 'option', 'title'] as const
    const dressed = {
      chip: 'tm-dress-chip',
      name: 'tm-dress-name',
      panel: 'tm-dress-panel',
      ...Object.fromEntries(parts.map(part => [part, `tm-dress-${part}`]))
    }
    const shown = mount(Menu, { props: { dressed, groups: GROUPS, label: 'pick another gauge', picked: 'clyde' } })
    expect([
      ...['chip', 'name', 'panel'].map(part => shown.get(`.tm-menu-${part}`).classes()),
      ...parts.map(part => shown.findAll(`.tm-menu-${part}`).filter(found => !found.classes(`tm-dress-${part}`)))
    ]).toStrictEqual([
      expect.arrayContaining(['tm-dress-chip']),
      expect.arrayContaining(['tm-dress-name']),
      expect.arrayContaining(['tm-dress-panel']),
      [],
      [],
      [],
      [],
      []
    ])
  })

  test('names an option whole where it splits nothing, and the first option where none is picked', () => {
    expect(menu().chip.find('.tm-menu-title').text()).toBe('Portland')
    expect(menu().chip.find('.tm-menu-detail').exists()).toBe(false)
    expect(menu('gone').chip.find('.tm-menu-title').text()).toBe('Port Clyde')
  })
})

describe('a menu with no option picked', () => {
  test('shows what it is given while nothing it lists is picked, its prompt in place of a title', () => {
    const { chip } = menu('none', UNPICKED)
    expect([chip.get('.tm-menu-title.tm-menu-prompt').text(), chip.find('.tm-menu-detail').exists()]).toStrictEqual([
      'Pick a gauge',
      false
    ])
    expect(chip.attributes('style')).toBe('--tm-hue: var(--tm-toronto-shown);')
  })

  test('opens on no option while nothing it lists is picked, reaching the first on the down arrow', async () => {
    const { chip, open, press, reached, shown } = menu('none', UNPICKED)
    await chip.trigger('click')
    expect([open(), shown.find('[data-highlighted]').exists()]).toStrictEqual([true, false])
    await press('ArrowDown')
    expect(reached()).toBe('Port Clyde, St. George')
  })
})

describe('the list a menu opens', () => {
  test('stays on the page shut, out of the tab order and hidden from a screen reader', () => {
    const { chip, panel } = menu()
    expect(chip.attributes('aria-expanded')).toBe('false')
    expect(panel.attributes('aria-hidden')).toBe('true')
    expect(panel.element.inert).toBe(true)
  })

  test('opens on the option picked, grouped under each heading, previews it, and takes the focus a frame later', async () => {
    const { chip, list, open, previews, reached } = menu()
    await chip.trigger('click')
    expect([open(), reached(), previews]).toStrictEqual([true, 'Portland', ['portland']])
    expect(list.findAll('[role=group]').map(group => group.find('.tm-menu-group').text())).toStrictEqual([
      'Covered by 2 passes',
      'Covered by no pass'
    ])
    expect(list.attributes('aria-activedescendant')).toBe(list.find('[data-highlighted]').attributes('id'))
    await after(FRAME)
    expect(document.activeElement).toBe(list.element)
  })
})

describe('moving through the list', () => {
  test.each([
    { key: 'ArrowDown', reached: 'Bath' },
    { key: 'ArrowUp', reached: 'Port Clyde, St. George' },
    { key: 'Home', reached: 'Port Clyde, St. George' },
    { key: 'End', reached: 'Bath' },
    { key: 'b', reached: 'Bath' },
    { key: 'P', reached: 'Port Clyde, St. George' }
  ])('moves to $reached on $key', async ({ key, reached: to }) => {
    const { chip, press, reached } = menu()
    await chip.trigger('click')
    await press(key)
    expect(reached()).toBe(to)
  })

  test('wraps past either end, and steps through every option a letter opens', async () => {
    const { chip, press, reached } = menu('bath')
    await chip.trigger('click')
    await press('ArrowDown')
    expect(reached()).toBe('Port Clyde, St. George')
    await after(1000)
    await press('p')
    expect(reached()).toBe('Portland')
  })

  test('leaves a key that moves nothing to the page', async () => {
    const { chip, list } = menu()
    await chip.trigger('click')
    const pressed = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'F2' })
    list.element.dispatchEvent(pressed)
    expect(pressed.defaultPrevented).toBe(false)
  })
})

describe('the chip while the list is shut', () => {
  test.each([
    { key: 'Enter', reached: 'Portland' },
    { key: ' ', reached: 'Portland' },
    { key: 'ArrowDown', reached: 'Portland' },
    { key: 'ArrowUp', reached: 'Portland' }
  ])('opens on $key, reaching the option picked', async ({ key, reached: to }) => {
    const { chip, open, reached } = menu()
    await focusing('.tm-menu-chip')
    await chip.trigger('keydown', { key })
    expect([open(), reached()]).toStrictEqual([true, to])
    await chip.trigger('click')
    expect(open()).toBe(false)
  })

  test.each([
    { key: 'Home', picked: 'clyde' },
    { key: 'End', picked: 'bath' },
    { key: 'ArrowLeft', picked: 'clyde' },
    { key: 'ArrowRight', picked: 'bath' },
    { key: 'b', picked: 'bath' }
  ])('picks $picked on $key without opening, as a native select does', async ({ key, picked: to }) => {
    const { chip, open, picked } = menu()
    await focusing('.tm-menu-chip')
    await chip.trigger('keydown', { key })
    expect([picked.value, open()]).toStrictEqual([to, false])
  })
})

describe('the rows a menu lists', () => {
  test('splits a row’s words as the chip does, while a reader hears them whole, and checks the row picked', () => {
    const rows = menu('bath').shown.findAll('.tm-menu-option')
    expect(rows.map(row => row.attributes('aria-label'))).toStrictEqual(['Port Clyde, St. George', 'Portland', 'Bath'])
    expect(rows.map(row => row.findAll('span:not(.tm-menu-mark)').map(one => one.text()))).toStrictEqual([
      ['Port Clyde', 'St. George'],
      ['Portland'],
      ['Bath']
    ])
    expect(rows.map(row => row.attributes('data-state'))).toStrictEqual(['unchecked', 'unchecked', 'checked'])
  })
})

describe('picking from the list and closing it', () => {
  test.each(['Enter', ' '])('picks the option reached on %j and closes onto the chip', async key => {
    const { chip, open, picked, press, previews } = menu()
    await chip.trigger('click')
    await press('ArrowDown')
    await press(key)
    await after(FRAME)
    expect([picked.value, open()]).toStrictEqual(['bath', false])
    expect(previews.at(-1)).toBeUndefined()
    expect(document.activeElement).toBe(chip.element)
  })

  test('closes on Escape without picking, back onto the chip', async () => {
    const { chip, open, picked, press } = menu()
    await chip.trigger('click')
    await after(FRAME)
    await press('Escape')
    await after(FRAME)
    expect([picked.value, open()]).toStrictEqual(['portland', false])
    expect(document.activeElement).toBe(chip.element)
  })

  test('reaches an option a mouse rests on but not one a touch crosses, keeps it once the mouse leaves, and picks one pressed', async () => {
    const { chip, picked, previews, reached, shown } = menu()
    await chip.trigger('click')
    const [clyde, , bath] = shown.findAll('.tm-menu-option')
    await clyde!.trigger('pointermove', { pointerType: 'touch' })
    expect(reached()).toBe('Portland')
    await bath!.trigger('pointermove', { pointerType: 'mouse' })
    await bath!.trigger('pointerleave', { pointerType: 'mouse' })
    expect([reached(), previews.at(-1)]).toStrictEqual(['Bath', 'bath'])
    await bath!.trigger('click')
    expect(picked.value).toBe('bath')
  })
})

describe('where the list scrolls on opening', () => {
  test('opens at the top when no option is picked, even after scrolling', async () => {
    const { chip, list } = menu('none', UNPICKED)
    laid(list.element, 50)
    list.element.scrollTop = 40
    await chip.trigger('click')
    await settled()
    expect(list.element.scrollTop).toBe(0)
  })

  test('centers the option picked once the list opens', async () => {
    const { chip, list } = menu('bath')
    laid(list.element, 50)
    await chip.trigger('click')
    await settled()
    expect(list.element.scrollTop).toBe(70)
  })
})

describe('where the list scrolls after opening', () => {
  test('brings an option below the list into view, and one above it back under the heading', async () => {
    const { chip, list, press } = menu('clyde')
    laid(list.element, 50)
    await chip.trigger('click')
    await settled()
    list.element.scrollTop = 0
    await press('End')
    await after(FRAME)
    expect(list.element.scrollTop).toBe(60)
    await press('Home')
    await after(FRAME)
    expect(list.element.scrollTop).toBe(0)
  })

  test('holds still for an option a mouse reached, which already stands in view', async () => {
    const { chip, list, shown } = menu('clyde')
    laid(list.element, 50)
    await chip.trigger('click')
    await settled()
    list.element.scrollTop = 7
    await shown.findAll('.tm-menu-option')[2]!.trigger('pointermove', { pointerType: 'mouse' })
    await after(FRAME)
    expect(list.element.scrollTop).toBe(7)
  })

  test('scrolls nothing where the menu has left the page before the list is laid out', async () => {
    const { chip, shown } = menu()
    await chip.trigger('click')
    shown.unmount()
    await settled()
    await expect(nextTick()).resolves.toBeUndefined()
  })
})

describe('where a menu closes', () => {
  test('closes once the focus leaves it, as Tab moves it on', async () => {
    const { chip, open, press, shown } = menu()
    await chip.trigger('click')
    await after(FRAME)
    await press('Tab')
    shown.find<HTMLElement>('.elsewhere').element.focus()
    await after(FRAME)
    expect([open(), document.activeElement?.className]).toStrictEqual([false, 'elsewhere'])
  })

  test('closes on a press anywhere outside it', async () => {
    const { chip, open, shown } = menu()
    await chip.trigger('click')
    await settled()
    await shown.find('.elsewhere').trigger('pointerdown')
    await after(FRAME)
    expect(open()).toBe(false)
  })
})
