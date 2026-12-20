import { expect, it } from 'vitest'
import { inlineStyles, missingSlots, pageParts, undeclared, unpainted } from './proof.ts'
import { Sheet } from './sheet/sheet.ts'

it('finds unpainted marks, images and drawings inside prose', () => {
  const drawing = '<svg class="tr-plate"><path class="tr-missing"/></svg>'
  const image = '<img src="/network_map.123.svg">'
  const css = '.tr-plate {width: 13px}'
  const page = `<main class="vp-doc">${drawing}</main>${image}<style>${css}</style>`
  expect(pageParts(page)).toStrictEqual({ blocks: [css], drawings: [drawing], images: [image], inProse: true })
  expect(unpainted(page, Sheet.read(css).classes)).toStrictEqual(['tr-missing'])
})

it('exempts legacy layers only in bundled sheets and rejects scheme queries for drawings', () => {
  const sheet = Sheet.read(
    '@layer legacy { .item { width: 13px } } @media (prefers-color-scheme: dark) { .tr, .tr-a, .other { color: inherit } }'
  )
  expect(undeclared(sheet, true)).toStrictEqual({ literals: [], scheme: ['tr', 'tr-a'] })
  expect(undeclared(sheet, false).literals).toHaveLength(1)
  expect(missingSlots([sheet]).length).toBeGreaterThan(0)
})

it('reports literal inline styles and unrounded coordinates', () => {
  const faults = inlineStyles('<svg><path opacity="0.6" style="width: 13px; color: #fff" d="M1.123456 0"/></svg>')
  for (const values of Object.values(faults)) expect(values.length).toBeGreaterThan(0)
})
