// @vitest-environment happy-dom
import { mount }            from '@vue/test-utils'
import { describe, expect } from 'vitest'
import { h, nextTick, ref } from 'vue'

import { Menu, type Offered, type Offering } from '../../../theme/controls/menu.ts'
import { after, test }                       from '../../common/harness/mounting.ts'

const GROUPS: readonly Offering[] = [
  {
    label   : 'Covered by 2 passes',
    options : [
      {
        detail : 'St. George',
        key    : 'clyde',
        label  : 'Port Clyde, St. George',
        mark   : '<svg></svg>',
        title  : 'Port Clyde',
        tone   : 'tm-gauge-target'
      },
      { key: 'portland', label: 'Portland', mark: '<svg></svg>', tone: 'tm-gauge-anchor' }
    ]
  },
  {
    label   : 'Covered by no pass',
    options : [{ key: 'bath', label: 'Bath', mark: '<svg></svg>', tone: 'tm-gauge-target' }]
  }
]

const UNPICKED: Offered = {
  key    : 'none',
  label  : 'Every gauge',
  mark   : '<svg></svg>',
  prompt : 'Pick a gauge',
  tone   : 'tm-ring-whole'
}

/**
 * Lays out every option `rows` apart in a panel `height` tall, beneath a
 * heading `head` tall, since happy-dom lays out nothing.
 */
function laid(panel: HTMLElement, height: number, head = 20, rows = 30): void {
  Object.defineProperty(panel, 'clientHeight', { value: height })
  Object.defineProperty(panel.querySelector('.tm-menu-group')!, 'offsetHeight', { value: head })
  for (const [at, option] of panel.querySelectorAll<HTMLElement>('.tm-menu-option').entries()) {
    Object.defineProperty(option, 'offsetTop', { value: head + at * rows })
    Object.defineProperty(option, 'offsetHeight', { value: rows })
  }
}

/**
 * A menu on the page with `from` picked, beside what it has written back as
 * previews and picks.
 */
function menu(from = 'portland', unpicked?: Offered) {
  const picked   = ref(from)
  const previews = [] as (string | undefined)[]
  const shown    = mount({
    render: () => h('div', [
      h(Menu, {
        'groups'          : GROUPS,
        'label'           : 'pick another gauge',
        'onPreview'       : (key?: string) => { previews.push(key) },
        'onUpdate:picked' : (key: string) => { picked.value = key },
        'picked'          : picked.value,
        'unpicked'        : unpicked
      }),
      h('button', { class: 'elsewhere' }, 'Elsewhere')
    ])
  }, { attachTo: document.body })
  const panel = shown.find<HTMLElement>('.tm-menu-panel')
  return {
    chip   : shown.find('.tm-menu-chip'),
    open   : () => panel.classes().includes('tm-menu-open'),
    panel,
    picked,
    press  : (key: string) => panel.trigger('keydown', { key }),
    previews,
    reached: () => shown.get('.tm-menu-active').attributes('aria-label'),
    shown
  }
}

describe('the chip a menu shows', () => {
  test('names the option picked in its tone, with a title and a detail where the option splits its words', () => {
    const { chip } = menu('clyde')
    expect(chip.find('.tm-menu-title').text()).toBe('Port Clyde')
    expect(chip.find('.tm-menu-detail').text()).toBe('St. George')
    expect(chip.classes()).toContain('tm-gauge-target')
    expect(chip.attributes('aria-label')).toBe('Port Clyde, St. George, pick another gauge')
  })

  test('names an option whole where it splits nothing, and the first option where none is picked', () => {
    expect(menu().chip.find('.tm-menu-title').text()).toBe('Portland')
    expect(menu().chip.find('.tm-menu-detail').exists()).toBe(false)
    expect(menu('gone').chip.find('.tm-menu-title').text()).toBe('Port Clyde')
  })

  test('shows what it is given while nothing it lists is picked, its prompt in place of a title', () => {
    const { chip } = menu('none', UNPICKED)
    expect([chip.get('.tm-menu-title.tm-menu-prompt').text(), chip.find('.tm-menu-detail').exists()])
      .toStrictEqual(['Pick a gauge', false])
    expect(chip.classes()).toContain('tm-ring-whole')
  })

  test('opens on its first option while nothing it lists is picked', async () => {
    const { chip, reached } = menu('none', UNPICKED)
    await chip.trigger('click')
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

  test('opens on the option picked, grouped under each heading, and previews it', async () => {
    const { chip, open, panel, previews, reached } = menu()
    await chip.trigger('click')
    expect(open()).toBe(true)
    expect(reached()).toBe('Portland')
    expect(previews).toStrictEqual(['portland'])
    expect(panel.findAll('[role=group]').map(group => group.find('.tm-menu-group').text()))
      .toStrictEqual(['Covered by 2 passes', 'Covered by no pass'])
    expect(panel.attributes('aria-activedescendant')).toBe(panel.find('.tm-menu-active').attributes('id'))
  })

})

describe('moving through the list', () => {
  test.each([
    { key: 'ArrowDown', reached: 'Bath' },
    { key: 'ArrowUp',   reached: 'Port Clyde, St. George' },
    { key: 'Home',      reached: 'Port Clyde, St. George' },
    { key: 'End',       reached: 'Bath' },
    { key: 'b',         reached: 'Bath' },
    { key: 'P',         reached: 'Port Clyde, St. George' }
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
    await press('p')
    expect(reached()).toBe('Portland')
  })

  test('leaves a key that moves nothing to the page', async () => {
    const { chip, panel } = menu()
    await chip.trigger('click')
    const pressed = new KeyboardEvent('keydown', { cancelable: true, key: 'x' })
    panel.element.dispatchEvent(pressed)
    expect(pressed.defaultPrevented).toBe(false)
  })

  test('opens from the chip on an arrow key, and not on any other', async () => {
    const { chip, open } = menu()
    await chip.trigger('keydown', { key: 'Enter' })
    expect(open()).toBe(false)
    await chip.trigger('keydown', { key: 'ArrowDown' })
    expect(open()).toBe(true)
    await chip.trigger('click')
    expect(open()).toBe(false)
  })
})

describe('the rows a menu lists', () => {
  test('splits a row’s words as the chip does, while a reader hears them whole', async () => {
    const { chip, shown } = menu()
    await chip.trigger('click')
    const rows = shown.findAll('.tm-menu-option')
    expect(rows.map(row => row.attributes('aria-label'))).toStrictEqual(['Port Clyde, St. George', 'Portland', 'Bath'])
    expect(rows.map(row => row.findAll('span:not(.tm-menu-mark)').map(one => one.text())))
      .toStrictEqual([['Port Clyde', 'St. George'], ['Portland'], ['Bath']])
  })
})

describe('picking from the list and closing it', () => {
  test.each(['Enter', ' '])('picks the option reached on %j and closes onto the chip', async key => {
    const { chip, open, picked, press, previews } = menu()
    await chip.trigger('click')
    await press('ArrowDown')
    await press(key)
    expect([picked.value, open()]).toStrictEqual(['bath', false])
    expect(previews.at(-1)).toBeUndefined()
    expect(document.activeElement).toBe(chip.element)
  })

  test('closes on Escape without picking, and on Tab without taking the focus back', async () => {
    const { chip, open, picked, press } = menu()
    await chip.trigger('click')
    await press('Escape')
    expect([picked.value, open()]).toStrictEqual(['portland', false])
    expect(document.activeElement).toBe(chip.element)
    await chip.trigger('click')
    await press('Tab')
    expect([open(), document.activeElement === chip.element]).toStrictEqual([false, false])
  })

  test('reaches an option the pointer rests on and picks one pressed', async () => {
    const { chip, picked, previews, reached, shown } = menu()
    await chip.trigger('click')
    const bath = shown.findAll('.tm-menu-option').find(option => option.text() === 'Bath')!
    await bath.trigger('pointerenter')
    expect([reached(), previews.at(-1)]).toStrictEqual(['Bath', 'bath'])
    await bath.trigger('click')
    expect(picked.value).toBe('bath')
  })

  test('closes on a press anywhere outside it', async () => {
    const { chip, open, shown } = menu()
    await chip.trigger('click')
    // vueuse takes a click outside only once a timer it set on the last click has run.
    await after(1)
    await shown.find('.elsewhere').trigger('pointerdown')
    await shown.find('.elsewhere').trigger('click')
    expect(open()).toBe(false)
  })
})

describe('where the list scrolls', () => {
  test('brings an option below the list into view, and one above it back under the heading', async () => {
    const { chip, panel, press } = menu('clyde')
    laid(panel.element, 50)
    await chip.trigger('click')
    await press('End')
    await nextTick()
    expect(panel.element.scrollTop).toBe(60)
    await press('Home')
    await nextTick()
    expect(panel.element.scrollTop).toBe(0)
  })

  test('holds still for an option the pointer reached, which already stands in view', async () => {
    const { chip, panel, shown } = menu('clyde')
    laid(panel.element, 50)
    await chip.trigger('click')
    panel.element.scrollTop = 7
    await shown.findAll('.tm-menu-option')[2]!.trigger('pointerenter')
    await nextTick()
    expect(panel.element.scrollTop).toBe(7)
  })

  test('scrolls nothing where the menu has left the page before the list is laid out', async () => {
    const { chip, shown } = menu()
    await chip.trigger('keydown', { key: 'ArrowDown' })
    shown.unmount()
    await expect(nextTick()).resolves.toBeUndefined()
  })
})
