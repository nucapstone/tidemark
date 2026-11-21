import { describe, expect, it } from 'vitest'

import { JOINED_MARK, SWATCH_COLOR, SWATCH_MARK, joinMark, swatchMark } from '../../lib/markdown/swatch.ts'
import { JOINS }                                                        from '../../lib/shared/data/holdings.ts'
import { PALETTE }                                                      from '../../lib/shared/identity/palette.ts'
import { JOINED }                                                       from '../../lib/shared/tables/drawings.ts'
import * as markup                                                      from '../common/harness/markup.ts'
import { SHEETS }                                                       from '../common/sheet/written.ts'
import { renderer }                                                     from '../common/site/renderer.ts'

const md     = await renderer(swatchMark)
const joined = await renderer(joinMark)

const swatched = (source: string): markup.Held[] =>
  markup.elementsIn(md.render(source)).filter(one => markup.classesOf(one.node).includes(SWATCH_MARK))


describe('setting a swatch beside a hex', () => {
  it('paints the swatch from the custom property the palette declares for the color', () => {
    expect(md.render(`the lead \`${PALETTE.toronto}\` blue`)).toBe(
      `<p>the lead <code class="${SWATCH_MARK}" style="--tm-swatch: var(--tm-toronto)">`
      + `${PALETTE.toronto}</code> blue</p>\n`
    )
  })

  it('sets one swatch per hex, in a table cell as in a sentence', () => {
    const table = `| **Hex** |\n|---|\n| \`${PALETTE.ground}\` |\n| \`${PALETTE['toronto-deep']}\` |`
    expect(swatched(table)).toHaveLength(2)
  })

  it.each([
    ['a hex the palette does not hold', '`#057871`'],
    ['a hex written in capitals', `\`${PALETTE.toronto.toUpperCase()}\``],
    ['a hex inside a longer span', `\`color: ${PALETTE.toronto}\``],
    ['a hex written as plain text', PALETTE.toronto],
    ['a hex in a heading, whose words reach the page outline', `## \`${PALETTE.toronto}\``]
  ])('leaves %s without a swatch', (_, source) => {
    expect(swatched(source)).toHaveLength(0)
  })
})

/**
 * A region of a table's columns named `region`, holding one row for `name`.
 */
const columns = (region: string, name: string): string =>
  `<!-- tidemark-${region} -->\n\n| **Column** | **Holds** |\n|---|---|\n| \`${name}\` | *A key* |\n\n<!-- /tidemark-${region} -->\n`
/**
 * How many shared keys' marks `source` sets.
 */
const marks = (source: string): number =>
  markup.elementsIn(joined.render(source)).filter(one => markup.attributeOf(one.node, 'class') === JOINED_MARK).length

describe('marking a shared key on its row of a table of columns', () => {
  it.for(JOINS)('sets %s\'s mark before its name in a region of a table\'s columns', name => {
    expect(joined.render(columns('tables-catalog', name))).toContain(`<td><span class="${JOINED_MARK}" aria-hidden="true">${JOINED[name]}</span><code>${name}</code>`)
  })

  it.each([
    ['a column no table joins on', columns('tables-catalog', 'latitude')],
    ['a region of another kind', columns('identity-palette', JOINS[0]!)],
    ['a table outside any region', `| **Column** |\n|---|\n| \`${JOINS[0]!}\` |\n`],
    ['a key named in a later cell', `<!-- tidemark-tables-x -->\n\n| a | b |\n|---|---|\n| one | \`${JOINS[0]!}\` |\n\n<!-- /tidemark-tables-x -->\n`]
  ])('sets no mark on %s', (_, source) => {
    expect(marks(source)).toBe(0)
  })
})

describe('the swatch a hex the palette holds opens on', () => {
  it('paints the swatch from the color the swatch rule sets on its code span', () => {
    expect(SHEETS.declaredFor(SWATCH_MARK).background?.reads).toStrictEqual([SWATCH_COLOR])
  })
})
