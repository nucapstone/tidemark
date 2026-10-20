import fs                from 'node:fs'
import { createRequire } from 'node:module'

import { describe, expect, it } from 'vitest'

import { Sheet }          from '../../../common/sheet/sheet.ts'
import type { StyleRule } from '../../../common/sheet/style.ts'
import { WRITTEN }        from '../../../common/sheet/written.ts'

const required = createRequire(import.meta.url)

/**
 * The command line's own sheet, and the sheet VitePress styles every page's
 * blocks of code with, each as the build reads it.
 */
const LINE = Sheet.read(WRITTEN.find(sheet => sheet.name === 'command/line.css')!.css)
const DOC  = Sheet.read(fs.readFileSync(
  required.resolve('vitepress/dist/client/theme-default/styles/components/vp-doc.css'), 'utf8'))

/**
 * The first rule of `sheet` naming every one of `names` that sets a least width.
 */
const narrowing = (sheet: Sheet, ...names: string[]): StyleRule => sheet.rules.find(rule =>
  rule.names(...names) && rule.declared.some(one => one.name === 'min-width'))!

describe('the task’s line in the command’s block', () => {
  it('shrinks to the room its row leaves, outranking the full width VitePress holds the code of a block to', () => {
    const [ours, theirs] = [narrowing(LINE, 'tm-command-task-line'), narrowing(DOC, 'code')]
    expect([ours.declared.find(one => one.name === 'min-width')!.values, ours.declared.find(one => one.name === 'text-overflow')?.values,
      theirs.declared.find(one => one.name === 'min-width')!.percent, ours.outranks(theirs)])
      .toStrictEqual([['0px'], ['ellipsis'], 100, true])
  })
})
