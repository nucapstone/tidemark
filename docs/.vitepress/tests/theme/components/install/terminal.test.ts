// @vitest-environment happy-dom
import { DURATIONS }              from '@tidemark/kit/drawing'
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'
import { nextTick }               from 'vue'

import * as replay                     from '../../../../lib/shared/install/replay.ts'
import { InstallTerminal }             from '../../../../theme/components/install/terminal.tsx'
import { after, asking, seeing, test } from '../../../common/harness/mounting.ts'

/**
 * The terminal mounted, replaying `from` the command it names, and what tells
 * it whether it is on the screen, which it starts on.
 */
async function mounted(from = 0, props: Record<string, unknown> = {}): Promise<{ see: (shown: boolean) => Promise<void>, terminal: VueWrapper }> {
  const see      = seeing()
  const terminal = mount(InstallTerminal, { attachTo: document.body, props: { from, ...props } })
  await see(true)
  return { see, terminal }
}

/**
 * The terminal mounted on the screen, replaying `from` the command it names.
 */
const shown = async (from = 0, props: Record<string, unknown> = {}): Promise<VueWrapper> =>
  (await mounted(from, props)).terminal

/**
 * Runs the clock on until the replay has played to its last beat, longer than
 * every wait it holds put together.
 */
const played = (): Promise<void> => after(replay.laid(0, '').beats.reduce((sum, beat) => sum + beat.wait, 0) + 1000)

/**
 * The words of every line a window holds, by window.
 */
const screens = (terminal: VueWrapper): string[][] => terminal.findAll('[aria-label^="Terminal"]')
  .map(screen => [...screen.element.children].map(line => line.textContent!.trim()))

/**
 * Every command line the terminal shows, by the words typed at its prompt,
 * which stand between the prompt and the line's margin.
 */
const commands = (terminal: VueWrapper): string[] => terminal.findAll('.group\\/line')
  .map(line => line.element.childNodes[1]!.textContent!)

describe('the install’s terminal', () => {
  test('types the installer at the prompt, a letter at a time, as soon as it is on the screen', async () => {
    const terminal = await shown()
    await after(replay.PACE.start + 3 * DURATIONS.type)
    expect(screens(terminal)[0]!.at(-1)).toBe('you@Mac ~ % cur')
  })

  test('runs the installer on its own, prints the note in place of its output, and opens a new window', async () => {
    const terminal = await shown()
    await after(replay.PACE.start + replay.COMMANDS[0]!.command.length * DURATIONS.type + replay.PACE.enters + replay.PACE.note + replay.PACE.least + replay.PACE.opens + 100)
    const [first] = screens(terminal)
    expect(first!.at(-1)).toContain('a new terminal opens next')
    expect(terminal.findAll('[aria-label^="Terminal"]').map(screen => screen.classes('opacity-55')))
      .toStrictEqual([true, false])
  })

  test('plays once to the settled screen, every command at its prompt and every line it printed', async () => {
    const terminal = await shown()
    await played()
    const [first, second] = screens(terminal)
    expect(commands(terminal)).toStrictEqual(replay.COMMANDS.map(one => one.command))
    expect(second!.at(-1)).toBe(`you@Mac ${replay.CLONE} %`)
    expect(first!).toHaveLength(3)
    expect(terminal.findAll('.group\\/line > span:last-child > span').map(time => time.text())).toStrictEqual(
      replay.COMMANDS.map(one => one.seconds).filter(seconds => seconds !== null).map(replay.timed))
    expect(terminal.findAll('.whitespace-pre').length).toBeGreaterThan(10)
  })

  test('rests on the settled screen rather than playing again, even once it comes back on the screen', async () => {
    const { see, terminal } = await mounted(1)
    await played()
    const settled = screens(terminal)
    await see(false)
    await see(true)
    await after(replay.PACE.start + DURATIONS.type)
    expect(screens(terminal)).toStrictEqual(settled)
  })

})

describe('playing the install again', () => {
  test('plays again from its first command on the control in the title bar, and says it has been used', async () => {
    const terminal = await shown(1)
    await played()
    expect(terminal.get('button[title]').attributes('aria-label')).toBe('Play the install again')
    await terminal.get('button[title]').trigger('click')
    await after(replay.PACE.start + DURATIONS.type)
    expect([terminal.emitted('used'), commands(terminal), screens(terminal)[0]!.at(-1)])
      .toStrictEqual([[[]], [], 'you@Mac ~ % g'])
  })

  test('sets the control that plays it again in the title bar of the window in use alone', async () => {
    const terminal = await shown()
    await played()
    expect(terminal.findAll('.shadow-window').map(window => window.find('button[title]').exists()))
      .toStrictEqual([false, true])
  })

  test('names the program running in the window’s title, and the shell once it ends', async () => {
    const terminal = await shown(1)
    await after(replay.PACE.start + replay.COMMANDS[1]!.command.length * DURATIONS.type + replay.PACE.enters + 10)
    const running = terminal.get('.truncate').text()
    await played()
    expect([running, terminal.get('.truncate').text()]).toStrictEqual(['you — git — 80×24', 'tidemark — -zsh — 80×24'])
  })

  test('keeps the shell in the window’s title while `cd` runs, as a shell’s own command does', async () => {
    const terminal = await shown(1)
    const beats    = replay.laid(1, '').beats
    const entering = replay.COMMANDS.findIndex(one => one.command === `cd ${replay.CLONE}`)
    const running  = beats.indexOf(beats.filter(beat => beat.moment.typing === entering).find(beat => beat.moment.running)!)
    await after(beats.slice(0, running + 1).reduce((sum, beat) => sum + beat.wait, 0) + 10)
    expect(terminal.get('.truncate').text()).toBe('you — -zsh — 80×24')
  })
})

describe('the replay on the page setting out the install', () => {
  test('opens in one window on the clone, the installer counted as run', async () => {
    const terminal = await shown(1)
    await played()
    expect(terminal.findAll('.shadow-window')).toHaveLength(1)
    expect(commands(terminal)[0]).toBe(replay.COMMANDS[1]!.command)
    expect(terminal.get('[aria-label^="Terminal"] > div').text()).toMatch(/^Last login: \w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d on ttys000$/u)
  })
})

describe('the replay as a reader meets it', () => {
  test('meets a reader who prefers reduced motion with the settled screen', async () => {
    await asking('reduce')
    const terminal = await shown(1)
    await nextTick()
    expect(commands(terminal)).toStrictEqual(replay.COMMANDS.slice(1).map(one => one.command))
    expect(screens(terminal)[0]!.at(-1)).toBe(`you@Mac ${replay.CLONE} %`)
  })

  test('plays nothing while its window is not shown, and plays once it is', async () => {
    const terminal = await shown(1, { shown: false })
    await played()
    const held = commands(terminal)
    await terminal.setProps({ shown: true })
    await played()
    expect([held, commands(terminal)]).toStrictEqual([[], replay.COMMANDS.slice(1).map(one => one.command)])
  })

  test('holds where it stands while it is off the screen, and plays on once it is back', async () => {
    const { see, terminal } = await mounted(1)
    await after(replay.PACE.start + 4 * DURATIONS.type)
    await see(false)
    const held = screens(terminal)
    await played()
    const still = screens(terminal)
    await see(true)
    await played()
    expect([still, commands(terminal).length]).toStrictEqual([held, replay.COMMANDS.length - 1])
  })

  test('copies a command line it holds, and says so for a moment', async () => {
    const terminal = await shown(1)
    await played()
    const copy = terminal.get('button.tm-button')
    await copy.trigger('click')
    await after(0)
    const copied = copy.text()
    await after(1400)
    expect([copy.attributes('aria-label'), copied, copy.text()])
      .toStrictEqual([`Copy ${replay.COMMANDS[1]!.command}`, 'Copied', 'Copy'])
  })

  test('keeps Copy rendered while it is clear, so the keyboard’s focus still reaches it and shows it', async () => {
    const terminal = await shown(1)
    await played()
    const copy = terminal.get('button.tm-button').classes()
    expect([copy.some(name => /(?:^|:)hidden$/u.test(name)), copy.filter(name => name.endsWith(':opacity-0'))])
      .toStrictEqual([false, ['hovers:not-group-hover/line:not-group-focus-within/line:opacity-0']])
  })
})
