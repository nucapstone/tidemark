import path from 'node:path'

import { compile }    from '@tailwindcss/node'
import { expect, it } from 'vitest'

const HERE   = path.join(import.meta.dirname, '../../../theme/tailwind')
const SOURCE = "@import '@tidemark/kit/theme.css'; @import './shapes.css'; @tailwind utilities;"

/**
 * The rules the shape language writes for `candidate`, compiled from the sheet
 * declaring it beside the theme its utilities read.
 */
async function built(candidate: string): Promise<string> {
  return (await compile(SOURCE, { base: HERE, onDependency: () => {} })).build([candidate])
}

it.each([
  { scoping: ':where(.dark, .dark *)', variant: 'dark' },
  { scoping: '@media (prefers-color-scheme: dark)', variant: 'system-dark' },
  { scoping: ':where([data-paused], [data-paused] *)', variant: 'paused' }
])('scopes a utility under $variant to $scoping', async ({ scoping, variant }) => {
  expect(await built(`${variant}:hidden`)).toContain(scoping)
})

it('sets each child of a box under wide-children as a block across the box at its own height', async () => {
  expect(await built('wide-children')).toMatch(/\{\s*display: block;\s*height: auto;\s*width: 100%;\s*\}/u)
})

it('grows a mark by a declared step rather than a written percentage', async () => {
  expect(await built('scale-125')).toContain('--tw-scale-x: var(--tm-scale-125);')
})
