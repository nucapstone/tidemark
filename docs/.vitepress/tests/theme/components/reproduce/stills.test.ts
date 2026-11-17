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
 * drawn from points alone, and `d` as it stands otherwise.
 */
function compacted(d: string): string {
  if (/[^\d\s,.LMZ-]/u.test(d)) return d
  const pen = { at: [0, 0], start: [0, 0] }
  return [...d.matchAll(/([LMZ])([^LMZ]*)/gu)].map(([, command = '', numbers = '']) => {
    if (command === 'Z') {
      pen.at = pen.start
      return 'z'
    }
    const to       = numbers.trim().split(/[\s,]+/u).map(value => Math.round(Number(value) / STEP) * STEP)
    const [dx, dy] = [to[0]! - pen.at[0]!, to[1]! - pen.at[1]!]
    if (command === 'L' && dx === 0 && dy === 0) return ''
    pen.at = to
    if (command === 'M') pen.start = to
    return `${command.toLowerCase()}${short(dx)}${dy < 0 ? '' : ','}${short(dy)}`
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

it('keeps a path drawn with any other command as it stands', () => {
  expect(compacted('M1.5 3.5 5 7l3.5-3.5')).toBe('M1.5 3.5 5 7l3.5-3.5')
})
