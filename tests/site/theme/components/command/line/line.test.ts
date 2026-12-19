// @vitest-environment happy-dom
import { type DOMWrapper, type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect, vi } from 'vitest'
import { nextTick }             from 'vue'

import { swatch }           from '../../../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { ANYTIME, OFFERED } from '../../../../../../docs/.vitepress/lib/shared/command/sentences.ts'
import { CommandLine }      from '../../../../../../docs/.vitepress/theme/components/command/line/line.tsx'
import { after, test }      from '../../../../common/harness/mounting.ts'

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
  shown.find(`.tm-stack-now [data-option="${option}"]`)

const folder = (shown: VueWrapper): DOMWrapper<HTMLElement> => shown.find('[id$="-folder"]')

const row = (shown: VueWrapper, value: string): DOMWrapper<HTMLElement> =>
  shown.find(`[role="option"][data-value="${value}"]`)

const tabNamed = (shown: VueWrapper, name: string): DOMWrapper<HTMLElement> =>
  shown.findAll<HTMLElement>('nav button').find(tab => tab.text() === name)!

const turn = (shown: VueWrapper): DOMWrapper<HTMLElement> =>
  shown.find('.tm-stack-now [aria-pressed]')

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
  test('opens on the first tab, selected, and paints the panel in its hue', async () => {
    const shown = await panel()
    expect(shown.findAll('[role="tab"][aria-selected="true"]').map(tab => tab.text())).toStrictEqual(['login earthdata'])
    expect((shown.element as HTMLElement).style.getPropertyValue('--tm-hue'))
      .toBe(swatch('seacaller'))
  })

  test('starts a tab a reader picks where its task runs it', async () => {
    const shown = await panel('fetch gauges')
    expect(shown.find('pre code').text()).toBe('tidemark fetch gauges')
    expect(typed(shown)).toBe('tidemark fetch gauges')
  })

  test('lists the errands in a menu, previewing each one pointed at, and names the one picked '
     + 'on its tab', async () => {
    const shown = await panel()
    expect(shown.get('[role="tablist"]').find('[data-option]').exists()).toBe(false)
    expect(shown.findAll('[role="tab"]').every(tab => tab.attributes('aria-controls') === undefined)).toBe(true)
    await shown.find('nav [data-option]').trigger('click')
    expect(shown.findAll('[role="option"] > :nth-child(2)').map(name => name.text()))
      .toStrictEqual(ANYTIME.map(errand => errand.name))
    await row(shown, 'tidemark cite').trigger('pointerenter')
    expect(shown.find('[data-token="peek"]').text()).toBe('tidemark cite')
    expect(shown.find('pre code').text()).toBe('tidemark cite')
    await row(shown, 'tidemark cite').trigger('click')
    await nextTick()
    expect(shown.find('nav [data-option]').text()).toBe('cite')
    expect(document.activeElement).toBe(shown.find('nav [data-option]').element)
    expect(shown.findAll('[role="tab"]').map(tab => tab.attributes('tabindex'))[0]).toBe('0')
    expect(typed(shown)).toBe('tidemark cite')
  })
})

describe('keyboard switching across subcommand tabs', () => {
  test('moves to the next subcommand on ArrowRight and clears errand preview on pointerleave', async () => {
    const shown = await panel()
    const tabs  = shown.findAll<HTMLButtonElement>('[role="tab"]')
    tabs[0]!.element.focus()
    await tabs[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(tabs[1]!.attributes('aria-selected')).toBe('true')
    await shown.find('nav [data-option]').trigger('click')
    await row(shown, 'tidemark cite').trigger('pointerenter')
    await shown.find('[role="listbox"]').trigger('pointerleave')
    expect(shown.find('[data-token="peek"]').exists()).toBe(false)
  })
})

describe('the sentence', () => {
  test('lays the sentence of every subcommand the panel offers in one stack, each but the live '
     + 'one inert and holding no control, so the panel keeps one height', async () => {
    const unseen = (await panel()).findAll('.tm-stack-layer:not(.tm-stack-now)')
    expect(unseen.map(layer => layer.attributes('inert'))).toStrictEqual(OFFERED.slice(1).map(() => ''))
    expect(unseen.flatMap(layer => layer.findAll('button'))).toHaveLength(0)
  })

  test('reads each blank’s value as a reader knows it', async () => {
    const shown = await panel('run')
    expect(shown.findAll('.tm-stack-now [data-option]').map(one => one.text()))
      .toStrictEqual(['every step', 'good', '', 'NAVD 88'])
  })

  test('turns a flag’s words and the line together', async () => {
    const shown = await panel()
    await turn(shown).trigger('click')
    expect(shown.find('.tm-stack-now p').text())
      .toBe('Check the login for NASA Earthdata, writing nothing.')
    expect(typed(shown)).toBe('tidemark login earthdata --check')
  })
})

describe('a folder', () => {
  test('opens under its blank with the option faint in the line and a ribbon to it, and closes '
     + 'on a second press', async () => {
    const shown = await panel('run')
    await blank(shown, '--reference').trigger('click')
    expect(folder(shown).attributes('hidden')).toBeUndefined()
    expect(blank(shown, '--reference').attributes('aria-expanded')).toBe('true')
    expect(shown.findAll('[data-token="ghost"]').map(word => word.text()))
      .toStrictEqual(['--reference', 'navd88'])
    expect(shown.find('svg path').attributes('d')).toMatch(/^M/u)
    await blank(shown, '--reference').trigger('click')
    expect(folder(shown).attributes('hidden')).toBeDefined()
    expect(shown.find('svg').exists()).toBe(false)
  })

  test('previews the value a reader points at, dashed and left out of what the button copies', async () => {
    const shown = await panel('run')
    await blank(shown, '--reference').trigger('click')
    await row(shown, 'ellipsoid').trigger('pointerenter')
    expect(shown.findAll('[data-token="peek"]').map(word => word.text()))
      .toStrictEqual(['--reference', 'ellipsoid'])
    expect(typed(shown)).toBe('tidemark run')
    await shown.find('[role="listbox"]').trigger('pointerleave')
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
    expect(shown.find('[data-token="peek"]').text()).toBe('Hohonu_tide_Port_Clyde_ME')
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

describe('the numbers', () => {
  test('takes a number typed into its blank, offering the presets beneath while the blank keeps '
     + 'the keyboard', async () => {
    const shown = await panel('run')
    const field = blank(shown, '--radius-m')
    field.element.focus()
    await nextTick()
    expect(shown.findAll('[role="option"] > :nth-child(2)').map(name => name.text())).toContain('10 km')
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
    expect(shown.find('[data-task] code').text()).toBe('mise run data:fetch:gauges')
    await shown.find('[data-task] button').trigger('click')
    await flushPromises()
    expect(written).toHaveBeenCalledOnce()
    expect(shown.find('[data-task] button').text()).toBe('copied')
  })

  test('cuts the task’s line short on an ellipsis where its row leaves it too little room', async () => {
    expect((await panel('fetch gauges')).find('[data-task] code').classes()).toEqual(expect.arrayContaining(['min-w-0', 'text-ellipsis']))
  })

  test('says what a task handing nothing on cannot run, and drops it', async () => {
    const shown = await panel()
    await turn(shown).trigger('click')
    expect(shown.find('[data-task] > :nth-child(2)').text()).toBe('mise run data:login:earthdata runs it without --check')
    await shown.find('[data-task] button').trigger('click')
    expect(typed(shown)).toBe('tidemark login earthdata')
  })

  test('keeps the task row’s room, empty, where no task runs the subcommand', async () => {
    expect((await panel('run')).find('[data-task="none"]').text()).toBe('')
  })
})
