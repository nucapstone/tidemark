import { describe, expect, it } from 'vitest'

import { rowsOf, summed } from '../../../../docs/.vitepress/lib/shared/common/columns.ts'

/**
 * Every rendered file the site imports, under its path.
 */
const RENDERED = import.meta.glob<unknown>('../../../../docs/.vitepress/lib/rendered/*.json', { eager: true, import: 'default' })
/**
 * The size in bytes past which Vite writes a JSON value as a string it parses
 * at load, which it does for an object under a key but never for an array.
 */
const STRINGIFIED = 10_000

describe('a table written one list per field', () => {
  it.each([
    { columns: { pass: [35, 270], seen: [true, false] }, rows: [{ pass: 35, seen: true }, { pass: 270, seen: false }] },
    { columns: { pass: [], seen: [] },                   rows: []                                                     },
    { columns: {},                                       rows: []                                                     }
  ])('reads $columns back as the rows $rows', ({ columns, rows }) => {
    expect(rowsOf<object>(columns)).toStrictEqual(rows)
  })
})

describe('numbers written as steps', () => {
  it.each([
    { numbers: [1690748763189, 1690748764189, 1690748764189], steps: [1690748763189, 1000, 0] },
    { numbers: [-718000, -718100, -717900],                   steps: [-718000, -100, 200]     },
    { numbers: [],                                            steps: []                       }
  ])('reads the steps $steps back as $numbers', ({ numbers, steps }) => {
    expect(summed(steps)).toStrictEqual(numbers)
  })
})

describe('the rendered files the site imports', () => {
  it('keep no array under a key past the size Vite parses an object at, so each such table loads as columns', () => {
    const arrays = Object.entries(RENDERED)
      .filter(([, value]) => !Array.isArray(value))
      .flatMap(([path, value]) => Object.entries(value as object).map(([key, held]) => ({ held: held as unknown, key, path })))
      .filter(one => Array.isArray(one.held))
      .filter(one => JSON.stringify(one.held).length > STRINGIFIED)
      .map(one => `${one.path} ${one.key}`)
    expect([Object.keys(RENDERED).length > 0, arrays]).toStrictEqual([true, []])
  })
})
