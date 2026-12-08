// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import { CLOSING }                      from '../../../../../docs/.vitepress/lib/shared/reproduce/script.ts'
import { COMMAND, PROMPT }              from '../../../../../docs/.vitepress/lib/shared/reproduce/session.ts'
import { InstallTerminal }              from '../../../../../docs/.vitepress/theme/components/install/terminal.tsx'
import { after, holding, seeing, test } from '../../../common/harness/mounting.ts'

/**
 * Longer than the session takes from the command to its closing line.
 */
const PLAYED = 60_000
/**
 * The command the session types.
 */
const TYPED = `${PROMPT}${COMMAND}`
/**
 * The columns the terminal shows on a page and in First Soundings' window.
 */
const WINDOWS = [{ cols: 80, windowed: false }, { cols: 64, windowed: true }]

/**
 * The terminal mounted, and what tells it whether it is on the screen, which
 * it starts on.
 */
async function mounted(props: Record<string, unknown> = {}): Promise<{ see: (shown: boolean) => Promise<void>, terminal: VueWrapper }> {
  const see      = seeing()
  const terminal = mount(InstallTerminal, { attachTo: document.body, props })
  await see(true)
  return { see, terminal }
}

/**
 * The words of every row the screen holds, the login line first.
 */
const rows = (terminal: VueWrapper): string[] =>
  [...terminal.get('[aria-label^="Terminal"]').element.children].map(row => row.textContent!)

describe('the install’s terminal', () => {
  test('opens on the login line and types the setup script’s command as soon as it is on the screen', async () => {
    const { terminal } = await mounted()
    await after(100)
    const [login, typed] = rows(terminal)
    expect([login, typed]).toStrictEqual([expect.stringMatching(/^Last login: \w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d on ttys000$/u), TYPED])
  })

  test('plays once to the closing line and the prompt it leaves', async () => {
    const { terminal } = await mounted()
    await after(PLAYED)
    expect(rows(terminal).slice(-2)).toStrictEqual([CLOSING, PROMPT.trimEnd()])
  })

  test('draws the cursor on the one row it stands on', async () => {
    const { terminal } = await mounted()
    await after(100)
    const typed = terminal.findAll('.bg-ink').length
    await after(PLAYED)
    expect([typed, terminal.findAll('.bg-ink').length]).toStrictEqual([1, 1])
  })
})

describe('the install terminal’s columns', () => {
  test.for(WINDOWS)('titles its $cols columns', async ({ cols, windowed }) => {
    const { terminal } = await mounted({ windowed })
    await after(100)
    const running = terminal.get('.truncate').text()
    await after(PLAYED)
    expect([running, terminal.get('.truncate').text()])
      .toStrictEqual([`you — sh — ${cols}×24`, `you — -zsh — ${cols}×24`])
  })

  test.for(WINDOWS)('draws curl’s finished bar once, to its $cols columns', async ({ cols, windowed }) => {
    const { terminal } = await mounted({ windowed })
    await after(PLAYED)
    const bars = rows(terminal)
      .filter(row => row.endsWith('100.0%'))
      .map(row => row.length)
    expect(bars).toStrictEqual([cols - 1])
  })

  test('stands each row whole, so curl’s bar keeps its shape and the screen scrolls sideways', async () => {
    const { terminal } = await mounted()
    await after(PLAYED)
    const screen = terminal.get('[aria-label^="Terminal"]')
    expect(screen.findAll(':scope > div:not(.whitespace-pre)')).toStrictEqual([])
  })
})

describe('playing the install again', () => {
  test('plays again from its command on the control in the title bar, and says it has been used', async () => {
    const { terminal } = await mounted()
    await after(PLAYED)
    const control = terminal.get('button[title]')
    await control.trigger('click')
    await after(100)
    expect([control.attributes('aria-label'), terminal.emitted('used'), rows(terminal).slice(1, 3)])
      .toStrictEqual(['Play the install again', [[]], [TYPED, '']])
  })
})

describe('the session as a reader meets it', () => {
  test('plays nothing while its window is not shown, and plays once it is', async () => {
    const { terminal } = await mounted({ shown: false })
    await after(PLAYED)
    const held = rows(terminal).slice(1)
    await terminal.setProps({ shown: true })
    await after(PLAYED)
    expect([held, rows(terminal).at(-2)]).toStrictEqual([[''], CLOSING])
  })

  test('holds where it stands while it is off the screen, and plays on from there once it is back', async () => {
    const { see, terminal } = await mounted()
    await after(8000)
    await see(false)
    const held = rows(terminal)
    await after(PLAYED)
    const still = rows(terminal)
    await see(true)
    await after(1000)
    const resumed = rows(terminal)
    await after(PLAYED)
    expect([still, resumed.join('\n') === held.join('\n'), rows(terminal).at(-2)])
      .toStrictEqual([held, false, CLOSING])
  })

  test('keeps to the newest row while the reader has not scrolled back from it', async () => {
    const { terminal } = await mounted()
    const screen       = terminal.get('[aria-label^="Terminal"]').element as HTMLElement
    vi.spyOn(screen, 'scrollHeight', 'get').mockReturnValue(1000)
    await after(2000)
    expect(screen.scrollTop).toBe(1000)
  })
})

describe('the session while the drawings hold', () => {
  test('meets a reader with the settled screen and plays nothing more', async () => {
    await holding()
    const { terminal } = await mounted()
    await nextTick()
    const settled = rows(terminal)
    await after(PLAYED)
    expect([settled.at(-2), rows(terminal)]).toStrictEqual([CLOSING, settled])
  })

  test('opens at the settled screen’s newest row once its window is shown', async () => {
    await holding()
    const { terminal } = await mounted({ shown: false })
    const screen       = terminal.get('[aria-label^="Terminal"]').element as HTMLElement
    vi.spyOn(screen, 'scrollHeight', 'get').mockReturnValue(1000)
    await terminal.setProps({ shown: true })
    await nextTick()
    expect(screen.scrollTop).toBe(1000)
  })
})
