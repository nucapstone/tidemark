// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

const isDark = vi.hoisted(() => ({ value: false }))

/**
 * VitePress hands a component the reader's scheme and the releases a replay
 * rebuilds only inside a running site.
 */
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData: () => ({ isDark, theme: { value: { replayable: [{ tag: '1.3.0' }, { tag: '1.2.0' }] } } })
}))

import { InstallTerminal }                       from '../../../../theme/components/install/terminal.tsx'
import { after, holding, seeing, test }          from '../../../common/harness/mounting.ts'

/**
 * The command the session types, replaying the newest release.
 */
const TYPED = 'you@Mac ~ % curl -fsSL https://tidemark.fyi/start | sh -s -- --replay 1.3.0'
/**
 * Longer than the session takes from the command to its verdict.
 */
const PLAYED = 60_000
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

  test('plays once to the verdict and the prompt it leaves', async () => {
    const { terminal } = await mounted()
    await after(PLAYED)
    expect(rows(terminal).slice(-2)).toStrictEqual(['Replay of 1.3.0 passed', 'you@Mac ~ %'])
  })

  test('draws the cursor on the row it stands on, and only while the script shows it', async () => {
    const { terminal } = await mounted()
    await after(100)
    const typed = terminal.findAll('.bg-ink').length
    await after(1500)
    expect([typed, terminal.findAll('.bg-ink').length]).toStrictEqual([1, 0])
  })

  test('prints in the dark scheme’s ink on a dark page', async () => {
    const light  = (await mounted()).terminal
    isDark.value = true
    const dark   = (await mounted()).terminal
    isDark.value = false
    await after(2000)
    expect(dark.get('[aria-label^="Terminal"]').html()).not.toBe(light.get('[aria-label^="Terminal"]').html())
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

  test.for(WINDOWS)('sets its strip once, to its $cols columns', async ({ cols, windowed }) => {
    const { terminal } = await mounted({ windowed })
    await after(PLAYED)
    expect(rows(terminal).filter(row => row.includes('▄')).map(row => row.trimEnd().length))
      .toStrictEqual([(Math.floor((cols - 7) / 7) + 1) * 7])
  })

  test('stands each row whole, so the strip keeps its shape and the screen scrolls sideways', async () => {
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
    expect([held, rows(terminal).at(-2)]).toStrictEqual([[''], 'Replay of 1.3.0 passed'])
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
    expect([still, resumed.join('\n') === held.join('\n'), rows(terminal).at(-2)]).toStrictEqual([held, false, 'Replay of 1.3.0 passed'])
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
    expect([settled.at(-2), rows(terminal)]).toStrictEqual(['Replay of 1.3.0 passed', settled])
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
