import { readFileSync }     from 'node:fs'
import { describe, expect } from 'vitest'

import * as paint              from '../../lib/shared/paint.ts'
import { READINGS, StripKey }  from '../../theme/components/strip-key.ts'
import { type Rendered, test } from '../common/mounting.ts'

const rack = (): Rendered[] => (StripKey() as unknown as Rendered).children as Rendered[]

describe('the key', () => {
  test('names one entry per mark the drawing carries', () => {
    expect(rack()).toHaveLength(READINGS.length)
  })

  test.each(READINGS)('says what the $name records in a full sentence', reading => {
    expect(reading.says.trim().endsWith('.')).toBe(true)
    expect(reading.says).not.toMatch(/—|[a-z]; [a-z]/u)
  })

  // A swatch is its own document, so a reference to a gradient resolves against nothing
  // there and the mark would come out unpainted on the page.
  test.each(READINGS)('draws the $name swatch from the marks the recorder declares', reading => {
    const drawn = paint.key(reading.mark)
    expect(drawn.startsWith('<svg ')).toBe(true)
    expect(drawn).toMatch(/class="tr-[a-z-]+"/u)
    expect(drawn).not.toMatch(/url\(#/u)
  })

  // Every entry is read at once, so none of them is behind a pointer a phone has not got.
  test('states every entry at rest, without a control to open one', () => {
    const drawn = JSON.stringify(rack())
    expect(drawn).not.toMatch(/button|onPointerenter|onFocus/u)
    for (const reading of READINGS) expect(drawn).toContain(reading.name)
  })

  test('sets the letter beside the three lengths and leaves the other two without one', () => {
    expect(READINGS.filter(reading => reading.letter).map(reading => reading.letter))
      .toStrictEqual(['h', 'd', 'z'])
  })
})

/** Every key class one component names, which two components must never share. */
const keyClasses = (from: string): Set<string> =>
  new Set([...readFileSync(new URL(from, import.meta.url), 'utf8').matchAll(/tm-[a-z-]*key[a-z-]*/gu)]
    .map(([found]) => found))

describe('the classes the two keys carry', () => {
  // A class both keys named would style each other's rows, which reads on the page as one
  // key's words stacked on top of another's.
  test('keeps the chart’s key off every class the strip’s key already owns', () => {
    const strip = keyClasses('../../theme/components/strip-key.ts')
    const chart = keyClasses('../../theme/components/coast-map.ts')
    expect([...chart].filter(one => strip.has(one))).toStrictEqual([])
  })
})
