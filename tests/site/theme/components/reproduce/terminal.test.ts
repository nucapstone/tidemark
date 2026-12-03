// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import { CLOSING }                        from '../../../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { COMMAND, PROMPT }                from '../../../../../docs/.vitepress/lib/shared/reproduce/session.ts'
import { StartSession }                   from '../../../../../docs/.vitepress/theme/components/reproduce/terminal.tsx'
import { after, holding, resizing, test } from '../../../common/harness/mounting.ts'

/**
 * The session, mounted on the page.
 */
const session = (): VueWrapper => mount(StartSession, { attachTo: document.body })

/**
 * The text of each row the terminal shows.
 */
const rows = (shown: VueWrapper): string[] => shown.findAll('.min-h-line').map(row => row.text())

describe('the setup script’s session', () => {
  test('types the command first and prints the closing line once the script ends', async () => {
    const shown  = session()
    await after(50)
    const opened = rows(shown)
    await after(60_000)
    expect([opened, rows(shown).at(-2)]).toStrictEqual([[`${PROMPT}${COMMAND}`, ''], CLOSING])
  })

  test('shows the last screen at once while the drawings hold', async () => {
    await holding()
    const shown = session()
    await nextTick()
    expect(rows(shown).at(-2)).toBe(CLOSING)
  })

  test('draws the cursor on the one row it stands on', async () => {
    const shown = session()
    await after(500)
    const typed = shown.findAll('.bg-ink').length
    await after(60_000)
    expect([typed, shown.findAll('.bg-ink').length]).toStrictEqual([1, 1])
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
})
