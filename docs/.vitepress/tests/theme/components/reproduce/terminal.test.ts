// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

const isDark = vi.hoisted(() => ({ value: false }))

/**
 * VitePress hands a component the reader's scheme only inside a running site.
 */
vi.mock('vitepress', async original => ({ ...await original<object>(), useData: () => ({ isDark }) }))

import { StartSession }                   from '../../../../theme/components/reproduce/terminal.tsx'
import { after, holding, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * The session replaying `tag`, mounted on the page.
 */
const session = (tag = '1.3.0'): VueWrapper =>
  mount(StartSession, { attachTo: document.body, props: { tag } })

/**
 * The text of each row the terminal shows.
 */
const rows = (shown: VueWrapper): string[] => shown.findAll('.min-h-line').map(row => row.text())

describe('the setup script’s session', () => {
  test('types the command first and prints the verdict once the script ends', async () => {
    const shown  = session()
    await after(500)
    const opened = rows(shown)
    await after(60_000)
    expect([opened, rows(shown).at(-2)]).toStrictEqual([
      ['you@Mac ~ % curl -fsSL https://tidemark.fyi/start | sh -s -- --replay 1.3.0', ''],
      'Replay of 1.3.0 passed'
    ])
  })

  test('shows the last screen at once while the drawings hold', async () => {
    await holding()
    const shown = session()
    await nextTick()
    expect(rows(shown).at(-2)).toBe('Replay of 1.3.0 passed')
  })

  test('plays again from the start for another release', async () => {
    const shown = session()
    await after(60_000)
    await shown.setProps({ tag: '2.0.0' })
    await after(500)
    expect(rows(shown)[0]).toBe('you@Mac ~ % curl -fsSL https://tidemark.fyi/start | sh -s -- --replay 2.0.0')
  })

  test('draws the cursor on the row it stands on, and only while the script shows it', async () => {
    const shown = session()
    await after(500)
    const typed = shown.findAll('.bg-ink').length
    await after(1500)
    expect([typed, shown.findAll('.bg-ink').length]).toStrictEqual([1, 0])
  })
})

describe('the session’s screen', () => {
  test.each([[484, '10px'], [968, '20px']])(
    'fits its 80 columns to a screen %i wide in type %s high',
    async (width, size) => {
      const resize = resizing()
      const shown  = session()
      await resize(width)
      expect((shown.find('.font-numerals').element as HTMLElement).style.fontSize).toBe(size)
    }
  )

  test.each([[0, 1], [400, 0]])(
    'keeps to the newest row from %i pixels above the end',
    async (back, scrolls) => {
      const shown  = session()
      const screen = shown.find('.overflow-auto').element as HTMLElement
      vi.spyOn(screen, 'scrollHeight', 'get').mockReturnValue(1000)
      vi.spyOn(screen, 'clientHeight', 'get').mockReturnValue(600)
      await after(500)
      const scrollTo   = vi.spyOn(screen, 'scrollTo')
      screen.scrollTop = 400 - back
      screen.dispatchEvent(new Event('scroll'))
      await after(2000)
      expect(scrollTo).toHaveBeenCalledTimes(scrolls)
    }
  )

  test('prints in the dark scheme’s ink on a dark page', async () => {
    const light  = session()
    isDark.value = true
    const dark   = session()
    isDark.value = false
    await after(2000)
    expect(dark.html()).not.toBe(light.html())
  })
})
