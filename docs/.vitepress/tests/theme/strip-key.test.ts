import { readFileSync }         from 'node:fs'
import { isVNode }              from 'vue'
import { describe, expect, vi } from 'vitest'

import type { Source }               from '../../lib/shared/paint.ts'
import { READINGS, StripKey }        from '../../theme/components/strip-key.ts'
import { test, type Rendered } from '../common/mounting.ts'

/** How long the key waits before it opens, before it swaps, and before it closes. */
const DWELL = 150
const GRACE = 240

/** Drives the key the way Vue would, recording which source it lights as it goes. */
function mounted(): { draw: () => Rendered, fire: (index: number, name: string) => void, lit: Source[] } {
  const lit: Source[] = []
  const setup = StripKey.setup as unknown as
    (props: { lit: (name: Source | null) => void }, context: unknown) => () => Rendered
  const render   = setup({ lit: name => lit.push(name as Source) }, {})
  const controls = (): Rendered[] => (render().children[0] as Rendered).children as Rendered[]
  return {
    draw : render,
    fire : (index, name) => { (controls()[index]!.props[name] as () => void)() },
    lit
  }
}

const said = (drawn: Rendered): Rendered[] => (drawn.children[1] as Rendered).children as Rendered[]

const open = (drawn: Rendered): Rendered[] =>
  said(drawn).filter(node => isVNode(node) && node.props?.['data-open'] === 'true')

describe('the key', () => {
  test('names one control per mark the strip carries', () => {
    expect(READINGS).toHaveLength(3)
    expect((mounted().draw().children[0] as Rendered).children).toHaveLength(READINGS.length)
  })

  test.each(READINGS)('says what the $name records in a full sentence', reading => {
    expect(reading.says.trim().endsWith('.')).toBe(true)
    expect(reading.says).not.toMatch(/—|[a-z]; [a-z]/u)
  })

  test('writes nothing until a reader reaches for a mark', () => {
    expect(open(mounted().draw())).toHaveLength(0)
  })

  test('waits a beat before it opens, so a pointer crossing the row opens nothing', () => {
    const { draw, fire } = mounted()
    fire(0, 'onPointerenter')
    expect(open(draw())).toHaveLength(0)
    vi.advanceTimersByTime(DWELL)
    expect(open(draw())).toHaveLength(1)
  })

  test('opens at once for a reader who tabs onto it', () => {
    const { draw, fire } = mounted()
    fire(1, 'onFocus')
    vi.advanceTimersByTime(1)
    expect(open(draw())).toHaveLength(1)
  })

  test('writes one sentence at a time, so two never share the line', () => {
    const { draw, fire } = mounted()
    fire(0, 'onFocus')
    vi.advanceTimersByTime(1)
    fire(2, 'onPointerenter')
    vi.advanceTimersByTime(DWELL)
    expect(open(draw())).toHaveLength(1)
    expect(open(draw())[0]!.children).toBe(READINGS[2]!.says)
  })

  test('lights the mark it is writing about, and sets the drawing back when it closes', () => {
    const { fire, lit } = mounted()
    fire(1, 'onPointerenter')
    vi.advanceTimersByTime(DWELL)
    fire(1, 'onPointerleave')
    vi.advanceTimersByTime(GRACE)
    expect(lit).toStrictEqual(['satellite', null])
  })

})

describe('lighting a source', () => {
  // Lighting the source already lit would rewrite the sentence a reader is partway through.
  test('does nothing when a reader reaches again for the source it already shows', () => {
    const { fire, lit } = mounted()
    fire(0, 'onClick')
    fire(0, 'onClick')
    expect(lit).toStrictEqual([READINGS[0]!.name])
  })
})

describe('the sentence it writes', () => {
  test('closes on a blur, since a reader tabbing away has left the row', () => {
    const { draw, fire } = mounted()
    fire(0, 'onFocus')
    vi.advanceTimersByTime(1)
    fire(0, 'onBlur')
    vi.advanceTimersByTime(GRACE)
    expect(open(draw())).toHaveLength(0)
  })

  test('opens at once for a reader who clicks, rather than making them wait', () => {
    const { draw, fire } = mounted()
    fire(2, 'onClick')
    expect(open(draw())).toHaveLength(1)
  })

  test('marks only the control whose sentence is being written', () => {
    const { draw, fire } = mounted()
    fire(1, 'onClick')
    const marked = ((draw().children[0] as Rendered).children as Rendered[])
      .map(node => node.props['data-open'])
    expect(marked).toStrictEqual(['false', 'true', 'false'])
  })

  test('blinks the nib while the pen is writing and stops once it has finished', () => {
    const { draw, fire } = mounted()
    fire(0, 'onClick')
    expect((draw().children[1] as Rendered).props['data-writing']).toBe('true')
    vi.advanceTimersByTime(READINGS[0]!.says.length * 20 + 500)
    expect((draw().children[1] as Rendered).props['data-writing']).toBe('false')
  })

  test('paces each sentence by its own length, so the pen writes at one speed', () => {
    const paced = said(mounted().draw())
      .slice(0, READINGS.length)
      .map(node => String((node.props?.style as Record<string, string> | undefined)?.['--tm-write']))
    expect(paced).toStrictEqual(READINGS.map(reading => `${reading.says.length * 17}ms`))
  })
})

/** Every key class one component names, which two components must never share. */
const keyClasses = (from: string): Set<string> =>
  new Set([...readFileSync(new URL(from, import.meta.url), 'utf8').matchAll(/tm-[a-z-]*key[a-z-]*/gu)]
    .map(([found]) => found))

describe('the classes the two keys carry', () => {
  // A class both keys named would style each other's rows, which reads on the page as one
  // key's sentences stacked on top of one another.
  test('keeps the chart\u2019s key off every class the strip\u2019s key already owns', () => {
    const strip = keyClasses('../../theme/components/strip-key.ts')
    const chart = keyClasses('../../theme/components/coast-map.ts')
    expect([...chart].filter(one => strip.has(one))).toStrictEqual([])
  })
})
