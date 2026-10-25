import { describe, expect, it } from 'vitest'

import { SWATCH_MARK, swatchMark } from '../../lib/markdown/swatch.ts'
import { PALETTE }                 from '../../lib/shared/identity/palette.ts'
import * as markup                 from '../common/harness/markup.ts'
import { renderer }                from '../common/site/renderer.ts'

const md = await renderer(swatchMark)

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
