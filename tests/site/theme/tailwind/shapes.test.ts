import path from 'node:path'

import { compile }    from '@tailwindcss/node'
import { expect, it } from 'vitest'

const HERE   = path.join(import.meta.dirname, '../../../../docs/.vitepress/theme/tailwind')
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

it.each([
  { candidate: 'scale-50', rule: '--tw-scale-x: var(--tm-scale-50);' },
  { candidate: 'scale-100', rule: '--tw-scale-x: var(--tm-scale-100);' },
  { candidate: 'scale-125', rule: '--tw-scale-x: var(--tm-scale-125);' },
  { candidate: 'opacity-15', rule: 'opacity: var(--tm-opacity-15);' }
])('writes $candidate on a declared step rather than a written percentage', async ({ candidate, rule }) => {
  expect(await built(candidate)).toContain(rule)
})

it('lays nothing beneath a frame on the sheer surface, and the raised ground wherever the surface is unset', async () => {
  expect(await built('on-sheer')).toContain('background-color: var(--tm-on-sheer, var(--tm-raised));')
})

it.each([
  { candidate: 'raised-fill-link/7', rule: 'fill: color-mix(in srgb, var(--tm-link) var(--tm-share-7), var(--tm-raised));' },
  { candidate: 'raised-stroke-ink/72', rule: 'stroke: color-mix(in srgb, var(--tm-ink) var(--tm-share-72), var(--tm-raised));' },
  { candidate: 'raised-edge-ink/24', rule: 'border-color: color-mix(in srgb, var(--tm-ink) var(--tm-share-24), var(--tm-raised));' },
  { candidate: 'raised-text-ink/50', rule: 'color: color-mix(in srgb, var(--tm-ink) var(--tm-share-50), var(--tm-raised));' },
  { candidate: 'raised-stop-link/50', rule: 'stop-color: color-mix(in srgb, var(--tm-link) var(--tm-share-50), var(--tm-raised));' },
  { candidate: 'raised-from-ink/72', rule: '--tw-gradient-from: color-mix(in srgb, var(--tm-ink) var(--tm-share-72), var(--tm-raised));' },
  { candidate: 'raised-to-link/50', rule: '--tw-gradient-to: color-mix(in srgb, var(--tm-link) var(--tm-share-50), var(--tm-raised));' }
])('mixes $candidate into the raised surface at a declared share', async ({ candidate, rule }) => {
  expect(await built(candidate)).toContain(rule)
})

it('marks a gradient’s stop in one color', async () => {
  expect(await built('stop-link')).toContain('stop-color: var(--tm-link);')
})

it('rims a card along its gradient’s two colors over a ground mixed into the raised surface', async () => {
  expect(await built('rimmed-link/7')).toContain(
    'padding-box, linear-gradient(135deg, var(--tw-gradient-from), var(--tw-gradient-to)) border-box;'
  )
})

it('dashes a line drawn as a ground in a color mixed into the raised surface', async () => {
  expect(await built('dashes-ink/24')).toContain(
    'repeating-linear-gradient(90deg, color-mix(in srgb, var(--tm-ink) var(--tm-share-24), var(--tm-raised)) 0'
  )
})

it('rings a box one stroke wide in a color laid over the clear at a declared share', async () => {
  expect(await built('haloed-ink/30')).toContain('--tw-ring-color: color-mix(in srgb, var(--tm-ink) var(--tm-share-30), transparent);')
})

it('runs a rule from black through the middle a widget hands it to white, in oklch', async () => {
  expect(await built('ramped')).toContain(
    'background: linear-gradient(to right in oklch, var(--tm-color-black), var(--tm-middle), var(--tm-color-white));'
  )
})

it('rounds a layer at the corners of the part it lies on', async () => {
  expect(await built('corners-inherit')).toContain('border-radius: inherit;')
})
