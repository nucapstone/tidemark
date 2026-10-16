// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { nextTick }               from 'vue'

import * as replay                         from '../../../../lib/shared/install/replay.ts'
import { InstallTerminal }                 from '../../../../theme/components/install/terminal.ts'
import { after, asking, seeing, test, touching } from '../../../common/mounting.ts'

/**
 * The terminal mounted on the screen, replaying `from` the command it names.
 */
async function shown(from = 0, props: Record<string, unknown> = {}): Promise<VueWrapper> {
  const see      = seeing()
  const terminal = mount(InstallTerminal, { attachTo: document.body, props: { from, ...props } })
  await see(true)
  return terminal
}

/**
 * Runs the replay on until a command waits at the prompt, or `left` steps of
 * the clock have run.
 */
async function waiting(terminal: VueWrapper, left = 400): Promise<void> {
  if (left === 0 || terminal.find('.tm-install-waiting').exists()) return
  await after(1500)
  await waiting(terminal, left - 1)
}

/**
 * Runs every command the replay has left, each once it waits at the prompt.
 */
async function runningAll(terminal: VueWrapper, left: number): Promise<void> {
  if (left === 0) return
  await waiting(terminal)
  await enter(terminal)
  await runningAll(terminal, left - 1)
}

/**
 * Presses Return in the window a reader types in.
 */
const enter = (terminal: VueWrapper): Promise<void> =>
  terminal.findAll('.tm-install-screen[tabindex="0"]').at(-1)!.trigger('keydown', { key: 'Enter' })

/**
 * The words of every line a window holds, by window.
 */
const screens = (terminal: VueWrapper): string[][] => terminal.findAll('.tm-install-screen')
  .map(screen => screen.findAll('.tm-install-line').map(line => line.text()))

describe('the install’s terminal', () => {
  test('types the installer at the prompt and waits there for Return', async () => {
    const terminal = await shown()
    await waiting(terminal)
    expect(terminal.get('.tm-install-waiting').text())
      .toBe(`you@Mac ~ % ${replay.COMMANDS[0]!.command}⏎ Return to run`)
  })

  test('runs the waiting command on Return, prints the note in place of its output, and opens a new window', async () => {
    const terminal = await shown()
    await waiting(terminal)
    await enter(terminal)
    await waiting(terminal)
    const [first, second] = screens(terminal)
    expect(first!.at(-1)).toContain('a new terminal opens next')
    expect(second!.at(-1)).toContain(replay.COMMANDS[1]!.command)
    expect(terminal.findAll('.tm-install-window').map(window => window.classes('tm-install-back')))
      .toStrictEqual([true, false])
  })

  test('runs the waiting command on a press of its prompt, and says it has been used', async () => {
    const terminal = await shown(1)
    await waiting(terminal)
    await terminal.get('.tm-install-waiting').trigger('click')
    expect(terminal.emitted('used')).toHaveLength(1)
    expect(terminal.find('.tm-install-waiting').exists()).toBe(false)
  })

  test('asks a reader on a device that only touches to tap the waiting command', async () => {
    touching()
    const terminal = await shown()
    await waiting(terminal)
    expect(terminal.get('.tm-install-hint').text()).toBe('Tap to run')
  })

  test('leaves Return alone while no command waits', async () => {
    const terminal = await shown(1)
    await enter(terminal)
    expect(terminal.emitted('used')).toBeUndefined()
  })

})

describe('the replay on the page setting out the install', () => {
  test('opens in one window on the clone, the installer counted as run', async () => {
    const terminal = await shown(1)
    await waiting(terminal)
    expect(terminal.findAll('.tm-install-window')).toHaveLength(1)
    expect(terminal.get('.tm-install-waiting').text()).toContain(replay.COMMANDS[1]!.command)
    expect(terminal.get('.tm-install-login').text()).toMatch(/^Last login: \w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d on ttys000$/u)
  })

  test('names the program running in the window’s title, and the shell once it ends', async () => {
    const terminal = await shown(1)
    await waiting(terminal)
    await enter(terminal)
    const running = terminal.get('.tm-install-title').text()
    await waiting(terminal)
    expect([running, terminal.get('.tm-install-title').text()]).toStrictEqual(['you — git — 80×24', 'you — -zsh — 80×24'])
  })

  test('prints every line each command printed, its time beside it once it has finished, at the end', async () => {
    const terminal = await shown(1)
    await runningAll(terminal, replay.COMMANDS.length - 1)
    await after(60_000)
    const lines = screens(terminal)[0]!
    expect(lines.at(-1)).toBe(`you@Mac ${replay.CLONE} %`)
    expect(terminal.findAll('.tm-install-time').map(time => time.text())).toStrictEqual(
      replay.COMMANDS.map(one => one.seconds).filter(seconds => seconds !== null).map(replay.timed))
    expect(terminal.findAll('.tm-install-boxed').length).toBeGreaterThan(10)
  })

})

describe('the replay as a reader meets it', () => {
  test('meets a reader who prefers reduced motion with each command typed whole', async () => {
    await asking('reduce')
    const terminal = await shown(1)
    await nextTick()
    expect(terminal.get('.tm-install-waiting').text()).toContain(replay.COMMANDS[1]!.command)
  })

  test('plays nothing while its window is not shown', async () => {
    const terminal = await shown(1, { shown: false })
    await after(10_000)
    expect(terminal.find('.tm-install-waiting').exists()).toBe(false)
    await terminal.setProps({ shown: true })
    await waiting(terminal)
    expect(terminal.find('.tm-install-waiting').exists()).toBe(true)
  })

  test('copies a command line it holds, and says so for a moment', async () => {
    const terminal = await shown(1)
    await waiting(terminal)
    await enter(terminal)
    const copy = terminal.get('.tm-install-copy')
    await copy.trigger('click')
    await after(0)
    const copied = copy.text()
    await after(1400)
    expect([copy.attributes('aria-label'), copied, copy.text()])
      .toStrictEqual([`Copy ${replay.COMMANDS[1]!.command}`, 'Copied', 'Copy'])
  })
})
