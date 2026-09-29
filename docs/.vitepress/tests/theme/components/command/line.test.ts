// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi }                   from 'vitest'
import { nextTick }                               from 'vue'

import * as commands   from '../../../../lib/shared/command/commands.ts'
import { swatch }      from '../../../../lib/shared/palette.ts'
import { ANYTIME }     from '../../../../lib/shared/command/sentences.ts'
import { CommandLine } from '../../../../theme/components/command/line.ts'
import { after, test } from '../../../common/mounting.ts'

const { sets: pinned } = commands.SUBCOMMANDS.find(subcommand =>
  subcommand.name === 'tidemark fetch gauges')!.task!

/**
 * The panel on an empty page, switched to the tab named `name` where one is
 * named.
 */
async function panel(name?: string): Promise<VueWrapper> {
  const shown = mount(CommandLine, { attachTo: document.body })
  if (name) await tabNamed(shown, name).trigger('click')
  return shown
}

const blank = (shown: VueWrapper, option: string): DOMWrapper<HTMLElement> =>
  shown.find(`.tm-stack-now .tm-command-says [data-option="${option}"]`)

const folder = (shown: VueWrapper): DOMWrapper<HTMLElement> => shown.find('.tm-command-folder')

const row = (shown: VueWrapper, value: string): DOMWrapper<HTMLElement> =>
  shown.find(`.tm-command-picker-row[data-value="${value}"]`)

const tabNamed = (shown: VueWrapper, name: string): DOMWrapper<HTMLElement> =>
  shown.findAll<HTMLElement>('.tm-command-tab').find(tab => tab.text() === name)!

const turn = (shown: VueWrapper): DOMWrapper<HTMLElement> =>
  shown.find('.tm-stack-now .tm-command-says .tm-command-turn')

/**
 * The line as the copy button copies it, leaving out every word only shown
 * while a reader points at or opens something.
 */
function typed(shown: VueWrapper): string {
  const line = shown.find('pre code').element.cloneNode(true) as HTMLElement
  for (const shownOnly of line.querySelectorAll('.vp-copy-ignore')) shownOnly.remove()
  return line.textContent!
}

describe('the tabs', () => {
  test('opens on the first tab, pressed, and paints the panel in its hue', async () => {
    const shown = await panel()
    expect(shown.findAll('[aria-pressed="true"]').map(tab => tab.text())).toStrictEqual(['login'])
    expect((shown.element as HTMLElement).style.getPropertyValue('--tm-command-hue'))
      .toBe(swatch('seacaller'))
  })

  test('starts a tab a reader picks where its task runs it', async () => {
    const shown = await panel('fetch gauges')
    const line  = `tidemark fetch gauges --start ${pinned['--start']} --end ${pinned['--end']}`
    expect(shown.find('pre code').text()).toBe(line)
    expect(typed(shown)).toBe(line)
  })

  test('lists the errands in a menu, previewing each one pointed at, and names the one picked '
     + 'on its tab', async () => {
    const shown = await panel()
    await shown.find('.tm-command-errands').trigger('click')
    expect(shown.findAll('.tm-command-picker-name').map(name => name.text()))
      .toStrictEqual(ANYTIME.map(errand => errand.name))
    await row(shown, 'tidemark cite').trigger('pointerenter')
    expect(shown.find('.tm-command-peek').text()).toBe('tidemark cite')
    expect(shown.find('pre code').text()).toBe('tidemark cite')
    await row(shown, 'tidemark cite').trigger('click')
    await nextTick()
    expect(shown.find('.tm-command-errands').text()).toBe('cite')
    expect(document.activeElement).toBe(shown.find('.tm-command-errands').element)
    expect(typed(shown)).toBe('tidemark cite')
  })
})

describe('the sentence', () => {
  test('lays every subcommand’s sentence in one stack, each but the live one inert and '
     + 'holding no control, so the panel keeps one height', async () => {
    const unseen = (await panel()).findAll('.tm-stack-layer:not(.tm-stack-now)')
    expect(unseen.map(layer => layer.attributes('inert'))).toStrictEqual(commands.SUBCOMMANDS.slice(1).map(() => ''))
    expect(unseen.flatMap(layer => layer.findAll('button'))).toHaveLength(0)
  })

  test('reads each blank’s value as a reader knows it', async () => {
    const shown = await panel('fetch gauges')
    expect(shown.findAll('.tm-stack-now .tm-command-says .tm-command-blank').map(one => one.text()))
      .toStrictEqual(['every gauge the ERDDAP serves', 'Jan 19, 2023', 'Aug 31, 2026'])
  })

  test('turns a flag’s words and the line together', async () => {
    const shown = await panel()
    await turn(shown).trigger('click')
    expect(shown.find('.tm-stack-now .tm-command-says').text())
      .toBe('Check the login for NASA Earthdata, writing nothing.')
    expect(typed(shown)).toBe('tidemark login --check')
  })
})

describe('a folder', () => {
  test('opens under its blank with the option faint in the line and a ribbon to it, and closes '
     + 'on a second press', async () => {
    const shown = await panel('run')
    await blank(shown, '--reference').trigger('click')
    expect(folder(shown).attributes('hidden')).toBeUndefined()
    expect(blank(shown, '--reference').attributes('aria-expanded')).toBe('true')
    expect(shown.findAll('.tm-command-ghost').map(word => word.text()))
      .toStrictEqual(['--reference', 'navd88'])
    expect(shown.find('.tm-command-ribbon path').attributes('d')).toMatch(/^M/u)
    await blank(shown, '--reference').trigger('click')
    expect(folder(shown).attributes('hidden')).toBeDefined()
    expect(shown.find('.tm-command-ribbon').exists()).toBe(false)
  })

  test('previews the value a reader points at, dashed and left out of what the button copies', async () => {
    const shown = await panel('run')
    await blank(shown, '--reference').trigger('click')
    await row(shown, 'ellipsoid').trigger('pointerenter')
    expect(shown.findAll('.tm-command-peek').map(word => word.text()))
      .toStrictEqual(['--reference', 'ellipsoid'])
    expect(typed(shown)).toBe('tidemark run')
    await shown.find('.tm-command-picker-rows').trigger('pointerleave')
  })

})

describe('picking in a folder', () => {
  test('sets the value a reader picks, then closes and returns them to the blank', async () => {
    const shown = await panel('run')
    await blank(shown, '--quality-flag').trigger('click')
    await row(shown, 'suspect').trigger('click')
    await nextTick()
    expect(typed(shown)).toBe('tidemark run --quality-flag suspect')
    expect(folder(shown).attributes('hidden')).toBeDefined()
    expect(document.activeElement).toBe(blank(shown, '--quality-flag').element)
  })

})

describe('closing a folder', () => {
  test.for([
    { leave: 'Escape', left: (shown: VueWrapper) => shown.trigger('keydown', { key: 'Escape' }) },
    {
      leave : 'focus moving out',
      left  : (shown: VueWrapper) => shown.trigger('focusout', { relatedTarget: document.body })
    },
    { leave: 'a press outside', left: async () => {
      await after(1)
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    } }
  ])('closes on $leave', async ({ left }) => {
    const shown = await panel('run')
    await blank(shown, '--quality-flag').trigger('click')
    await left(shown)
    await nextTick()
    expect(folder(shown).attributes('hidden')).toBeDefined()
  })

  test('stays open on Escape where none is open, and on focus moving within the panel', async () => {
    const shown = await panel('run')
    await shown.trigger('keydown', { key: 'Escape' })
    await blank(shown, '--quality-flag').trigger('click')
    await shown.trigger('focusout', { relatedTarget: blank(shown, '--reference').element })
    await shown.trigger('focusout', { relatedTarget: null })
    expect(folder(shown).attributes('hidden')).toBeUndefined()
  })

})

describe('the lists', () => {
  test('names and drops words in a list, previewing each one pointed at, and stays open', async () => {
    const shown = await panel('fetch gauges')
    await blank(shown, 'GAUGES').trigger('click')
    await row(shown, 'Hohonu_tide_Port_Clyde_ME').trigger('pointerenter')
    expect(shown.find('.tm-command-peek').text()).toBe('Hohonu_tide_Port_Clyde_ME')
    await row(shown, 'Hohonu_tide_Port_Clyde_ME').trigger('click')
    expect(typed(shown)).toMatch(/ Hohonu_tide_Port_Clyde_ME$/u)
    expect(blank(shown, 'GAUGES').text()).toBe('Port Clyde')
    await row(shown, 'Hohonu_tide_ME_JON').trigger('click')
    expect(blank(shown, 'GAUGES').text()).toBe('2 gauges')
    await row(shown, 'Hohonu_tide_Port_Clyde_ME').trigger('click')
    expect(typed(shown)).toMatch(/ Hohonu_tide_ME_JON$/u)
    expect(folder(shown).attributes('hidden')).toBeUndefined()
  })
})

describe('the numbers and the days', () => {
  test('takes a number typed into its blank, offering the presets beneath while the blank keeps '
     + 'the keyboard', async () => {
    const shown = await panel('run')
    const field = blank(shown, '--radius-m')
    field.element.focus()
    await nextTick()
    expect(shown.findAll('.tm-command-picker-name').map(name => name.text())).toContain('20 km')
    expect(document.activeElement).toBe(field.element)
    expect((field.element as HTMLInputElement).value).toBe('5000')
    await field.setValue('3a000')
    expect(typed(shown)).toBe('tidemark run --radius-m 3000')
    await field.trigger('blur')
    expect((field.element as HTMLInputElement).value).toBe('3,000')
  })

  test('moves the keyboard from a number’s blank into its presets on the down arrow alone', async () => {
    const shown = await panel('run')
    const field = blank(shown, '--radius-m')
    field.element.focus()
    await nextTick()
    await field.trigger('keydown', { key: 'ArrowUp' })
    expect(document.activeElement).toBe(field.element)
    await field.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement).toBe(row(shown, '5000').element)
  })

  test('picks a day from the calendar', async () => {
    const shown = await panel('fetch gauges')
    await blank(shown, '--end').trigger('click')
    await shown.find('[data-day="2026-08-10"]').trigger('pointerenter')
    expect(shown.findAll('.tm-command-peek').map(word => word.text())).toStrictEqual(['2026-08-10'])
    await shown.find('[data-day="2026-08-10"]').trigger('click')
    expect(blank(shown, '--end').text()).toBe('Aug 10, 2026')
  })
})

describe('the block', () => {
  test('is set as the site sets a code block, so VitePress’s own button copies the line', async () => {
    const block = (await panel()).find('div.language-bash')
    expect(block.findAll(':scope > *').map(child => child.element.tagName))
      .toStrictEqual(['BUTTON', 'SPAN', 'PRE', 'DIV'])
    expect(block.find('button').attributes()).toMatchObject({ 'class': 'copy', 'data-copied': 'Copied' })
  })

  test('offers the task’s own line to copy where it runs exactly what the reader set', async () => {
    const written = vi.spyOn(navigator.clipboard, 'write').mockResolvedValue()
    const shown   = await panel('fetch gauges')
    expect(shown.find('.tm-command-task-line').text()).toBe('mise run data:fetch:gauges')
    await shown.find('.tm-command-copy').trigger('click')
    await flushPromises()
    expect(written).toHaveBeenCalledOnce()
    expect(shown.find('.tm-command-copy').text()).toBe('copied')
  })

  test('says which of its own settings the reader moved, and sets them back', async () => {
    const shown = await panel('fetch gauges')
    await blank(shown, '--start').trigger('click')
    await shown.find('[data-day="2023-01-20"]').trigger('click')
    expect(shown.find('.tm-command-task-note').text())
      .toBe(`mise run data:fetch:gauges sets --start ${pinned['--start']}`)
    await shown.find('.tm-command-use').trigger('click')
    expect(shown.find('.tm-command-task-line').text()).toBe('mise run data:fetch:gauges')
  })

  test('says what a task handing nothing on cannot run, and drops it', async () => {
    const shown = await panel()
    await turn(shown).trigger('click')
    expect(shown.find('.tm-command-task-note').text()).toBe('mise run data:login runs it without --check')
    await shown.find('.tm-command-use').trigger('click')
    expect(typed(shown)).toBe('tidemark login')
  })

  test('keeps the task row’s room, empty, where no task runs the subcommand', async () => {
    expect((await panel('run')).find('.tm-command-untasked').text()).toBe('')
  })
})
