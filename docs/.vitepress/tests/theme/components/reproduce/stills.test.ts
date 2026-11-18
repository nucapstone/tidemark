// @vitest-environment happy-dom
import { mount }                  from '@vue/test-utils'
import { expect, it, vi }         from 'vitest'
import { type VNode, h, nextTick } from 'vue'

// A still is drawn outside any page, its addresses joined onto the site's root.
vi.mock('vitepress', async original => ({
  ...await original<object>(),
  useData  : () => ({ frontmatter: { value: {} } }),
  withBase : (path: string) => path
}))

import { FETCHED }        from '../../../../lib/shared/data/clone.ts'
import { Shelf }          from '../../../../theme/components/data/shelf.tsx'
import { PassHeights }    from '../../../../theme/components/heights/heights.tsx'
import type { Widgets }   from '../../../../theme/components/reproduce/previews.tsx'
import { GaugeResiduals } from '../../../../theme/components/residuals/residuals.tsx'
import { resizing }       from '../../../common/harness/mounting.ts'

/**
 * How a widget's still is drawn: the widget as its preview draws it, the
 * parts the preview never shows, dropped, and the drawings it shows only
 * once opened, emptied down to the box their `viewBox` gives them.
 */
interface Still {
  drawn   : () => VNode
  dropped : readonly string[]
  emptied : readonly string[]
}

/**
 * The width a widget's drawing measures inside its 1 px border, as the
 * previews lay each widget 640 px wide.
 */
const MEASURED = 638
/**
 * The pixels each point of a path drawn from points alone is kept to.
 */
const STEP = 0.5
/**
 * The attributes naming another element by its id, dropped with the ids
 * themselves, since a preview drawing a still twice would repeat each id.
 */
const NAMING = ['aria-controls', 'aria-describedby', 'aria-labelledby', 'for', 'id'] as const
/**
 * Each widget's still by the name a step gives it: the pass heights over the
 * map, its menu's list, the drawing of a pass it zooms into, and the pin
 * carried into that drawing left out; the residuals whole; and the Data
 * overview's clone holding every place a fetch fills, stamped as unpacked
 * from the release, its instruments, their wires, and the cards beneath the
 * shelf left out.
 */
const STILLS: Readonly<Record<keyof Widgets, Still>> = {
  heights: {
    drawn   : () => h(PassHeights),
    dropped : ['[data-select-content]', '[data-carry="carrier"]', '[inert] > [data-zoom="reading"]'],
    emptied : ['[inert] svg']
  },
  residuals: { drawn: () => h(GaugeResiduals), dropped: [], emptied: [] },
  shelf: {
    drawn   : () => h(Shelf, {
      blocks  : {},
      fetched : FETCHED.map(holding => holding.key),
      stamped : { false: 'Unpacked', true: 'Shipped' }
    }, { default: () => [] }),
    dropped : ['figure > * > :not([data-shelf])', '[data-shelf] > :not([data-tiles])'],
    emptied : []
  }
}

/**
 * A number as short as a path writes it, its leading zero left out.
 */
const short = (value: number): string => String(value).replace(/^(-?)0\./u, '$1.')

/**
 * The path `d` draws, written with relative moves and lines, each point kept
 * to `STEP`, a line to where the pen already stands left out, where it is
 * drawn from points alone, each point after a move's first a line, and `d` as
 * it stands otherwise. A number ends where a sign or a second decimal point
 * opens the next, as a path writes them.
 */
function compacted(d: string): string {
  if (/[^\d\s,.LMZ-]/u.test(d)) return d
  const pen      = { at: [0, 0], start: [0, 0] }
  const commands = [...d.matchAll(/([LMZ])([^LMZ]*)/gu)].map(([, command = '', numbers = '']) => ({
    command,
    numbers: (numbers.match(/-?(?:\d+\.?\d*|\.\d+)/gu) ?? []).map(value => Math.round(Number(value) / STEP) * STEP)
  }))
  const paired   = ({ command, numbers }: (typeof commands)[number]): boolean =>
    command === 'Z' ? numbers.length === 0 : numbers.length > 0 && numbers.length % 2 === 0
  if (!commands.every(paired)) return d
  return commands.flatMap(({ command, numbers }) => {
    if (command === 'Z') {
      pen.at = pen.start
      return ['z']
    }
    return Array.from({ length: numbers.length / 2 }, (_, index) => {
      const to       = numbers.slice(index * 2, index * 2 + 2)
      const line     = command === 'L' || index > 0
      const [dx, dy] = [to[0]! - pen.at[0]!, to[1]! - pen.at[1]!]
      if (line && dx === 0 && dy === 0) return ''
      pen.at = to
      if (!line) pen.start = to
      return `${line ? 'l' : 'm'}${short(dx)}${dy < 0 ? '' : ','}${short(dy)}`
    })
  }).join('')
}

/**
 * The markup of `still` as its widget draws it at `MEASURED`, each part it
 * drops left out, each drawing it empties emptied, each id and every
 * attribute naming one left out, and each path compacted.
 */
async function stilled(still: Still): Promise<string> {
  const resize  = resizing()
  const wrapper = mount({ render: still.drawn })
  await resize(MEASURED)
  await new Promise(requestAnimationFrame)
  await nextTick()
  const root = wrapper.element as Element
  const found = (selectors: readonly string[]): Element[] =>
    selectors.flatMap(selector => [...root.querySelectorAll(selector)])
  for (const part of found(still.dropped)) part.remove()
  for (const drawing of found(still.emptied)) drawing.replaceChildren()
  for (const named of root.querySelectorAll(NAMING.map(name => `[${name}]`).join())) {
    for (const name of NAMING) named.removeAttribute(name)
  }
  for (const path of root.querySelectorAll('path[d]')) {
    path.setAttribute('d', compacted(path.getAttribute('d')!))
  }
  const markup = root.outerHTML
  wrapper.unmount()
  return markup
}

// The snapshot is the committed still, so `mise draw` writes what each preview draws.
it.for(Object.entries(STILLS))('writes the still of %s as its preview draws it', async ([name, drawn]) => {
  await expect(await stilled(drawn)).toMatchFileSnapshot(`../../../../lib/rendered/still-${name}.html`)
})

it('writes relative lines kept to half a pixel for a path drawn from points alone', () => {
  expect(compacted('M10.2,20.4L10.3,20.6L13.9,18ZM11,19L11.1,19.2')).toBe('m10,20.5l.5,0l3.5-2.5zm1-1.5')
})

it('draws each point after a move’s first as a line', () => {
  expect(compacted('M1 2 3 4L5 6 7 8')).toBe('m1,2l2,2l2,2l2,2')
})

it('reads a minus sign as the start of the next number', () => {
  expect(compacted('M-1-2L3-4')).toBe('m-1-2l4-2')
})

it('closes a move drawn through several points back to its first', () => {
  expect(compacted('M1 2 3 4ZM5 6')).toBe('m1,2l2,2zm4,4')
})

it('leaves out a point after a move’s first where the pen already stands', () => {
  expect(compacted('M1 2 1.1 2 3 4')).toBe('m1,2l2,2')
})

it('reads a second decimal point as the start of the next number', () => {
  expect(compacted('M.5.5L1.5.5')).toBe('m.5,.5l1,0')
})

it.for(['M1.5 3.5 5 7l3.5-3.5', 'M1 2 3', 'M1 2Z3', 'M1 2L'])('keeps the path %s, drawn some other way, as it stands', d => {
  expect(compacted(d)).toBe(d)
})
