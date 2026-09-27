// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect }       from 'vitest'

import * as commands   from '../../lib/shared/commands.ts'
import { CommandLine } from '../../theme/components/command-line.ts'
import { test }        from '../common/mounting.ts'

/**
 * The panel on an empty page, with the subcommand named `name` picked.
 */
async function picked(name: string): Promise<VueWrapper> {
  const panel = mount(CommandLine, { attachTo: document.body })
  const pick  = panel.findAll('.tm-command-pick').find(button => `tidemark ${button.text()}` === name)!
  await pick.trigger('click')
  return panel
}

const lines = (panel: VueWrapper): string[] => panel.findAll('pre').map(block => block.text())

describe('the picks', () => {
  test('offer one button per subcommand, naming it without the command, the first one pressed', () => {
    const picks = mount(CommandLine).findAll('.tm-command-pick')
    expect(picks.map(pick => pick.text())).toStrictEqual(
      commands.SUBCOMMANDS.map(subcommand => subcommand.name.replace('tidemark ', ''))
    )
    expect(picks.map(pick => pick.attributes('aria-pressed'))).toStrictEqual(
      commands.SUBCOMMANDS.map((_, index) => String(index === 0))
    )
  })

  test('start a newly picked subcommand from its own task, and press its pick alone', async () => {
    const panel = await picked('tidemark catalog')
    await panel.find('input[aria-label="--check"]').setValue(true)
    await panel.findAll('.tm-command-pick').find(pick => pick.text() === 'login')!.trigger('click')
    expect(lines(panel)).toStrictEqual([`${commands.RUNNER} tidemark login`, 'mise run data:login'])
    expect(panel.findAll('[aria-pressed="true"]').map(pick => pick.text())).toStrictEqual(['login'])
  })

  test('set the picked subcommand’s summary above its lines', async () => {
    const panel = await picked('tidemark catalog')
    expect(panel.find('.tm-command-says').text()).toBe(
      commands.SUBCOMMANDS.find(subcommand => subcommand.name === 'tidemark catalog')!.summary
    )
  })
})

describe('the lines', () => {
  test('set each line as the site sets a code block, so VitePress’s own button copies it', async () => {
    const block = (await picked('tidemark catalog')).find('div.language-bash')
    expect(block.findAll(':scope > *').map(child => child.element.tagName)).toStrictEqual([
      'BUTTON', 'SPAN', 'PRE'
    ])
    expect(block.find('button').classes()).toContain('copy')
  })

  test('start a subcommand a task runs on that task’s own line', async () => {
    expect(lines(await picked('tidemark fetch gauges'))).toStrictEqual([
      `${commands.RUNNER} tidemark fetch gauges --start 2023-03-27 --end 2026-08-31`,
      'mise run data:gauges'
    ])
  })

  test('carry a flag the reader turns on into both lines, where the task passes it on', async () => {
    const panel = await picked('tidemark catalog')
    await panel.find('input[aria-label="--check"]').setValue(true)
    expect(lines(panel)).toStrictEqual([
      `${commands.RUNNER} tidemark catalog --check`,
      'mise run data:catalog -- --check'
    ])
  })

  test('hand the task the gauges a reader names after `--`', async () => {
    const panel = await picked('tidemark fetch gauges')
    await panel.find('input[aria-label="STATIONS"]').setValue('Hohonu_tide_Bath_ME')
    expect(lines(panel)[1]).toBe('mise run data:gauges -- Hohonu_tide_Bath_ME')
  })

  test('name no task line once the reader moves a day the task sets, and say why', async () => {
    const panel = await picked('tidemark fetch gauges')
    await panel.find('input[aria-label="--start"]').setValue('2024-01-01')
    expect(lines(panel)).toHaveLength(1)
    expect(panel.find('.tm-command-untasked').text()).toContain('mise run data:gauges')
  })

  test('say so where no task runs the subcommand', async () => {
    const panel = await picked('tidemark run')
    expect(lines(panel)).toStrictEqual([`${commands.RUNNER} tidemark run`])
    expect(panel.find('.tm-command-untasked').text()).toBe('No mise task runs this subcommand.')
  })

  test('carry a value picked from a closed set into the line', async () => {
    const panel = await picked('tidemark run')
    await panel.find('select[aria-label="--quality-flag"]').setValue('suspect')
    expect(lines(panel)[0]).toBe(`${commands.RUNNER} tidemark run --quality-flag suspect`)
  })
})

describe('the options', () => {
  test('state what each option accepts beside what it comes to when left out', async () => {
    const panel = await picked('tidemark run')
    const taken = panel.findAll('.tm-command-takes').map(row => row.text())
    expect(taken).toContain('A whole number · Default 5000')
    expect(taken).toContain('No value · Off')
  })

  test('say so where a subcommand takes none', async () => {
    const panel = await picked('tidemark clean')
    expect(panel.find('.tm-command-options').exists()).toBe(false)
    expect(panel.text()).toContain('It takes no options.')
  })
})
