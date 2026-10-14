import path from 'node:path'

import { compile }    from 'tailwindcss'
import { expect, it } from 'vitest'

import { loaded } from '../../../lib/shared/drawing/sheet.ts'

const HERE   = path.join(import.meta.dirname, '../../../theme/tailwind')
const SOURCE = "@import '../../lib/rendered/theme.css'; @import './shapes.css'; @tailwind utilities;"

/**
 * The rules the shape language writes for `candidate`, compiled from the sheet
 * declaring it beside the theme its utilities read.
 */
async function built(candidate: string): Promise<string> {
  return (await compile(SOURCE, { base: HERE, loadStylesheet: loaded })).build([candidate])
}

it.each([
  { scoping: ':where(.dark, .dark *)', variant: 'dark' },
  { scoping: '@media (prefers-color-scheme: dark)', variant: 'system-dark' },
  { scoping: ':where([data-paused], [data-paused] *)', variant: 'paused' }
])('scopes a utility under $variant to $scoping', async ({ scoping, variant }) => {
  expect(await built(`${variant}:hidden`)).toContain(scoping)
})
