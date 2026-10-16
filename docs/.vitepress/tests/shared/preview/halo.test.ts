import { describe, expect, it } from 'vitest'

import { sectionCard }                                   from '../../../lib/shared/preview/halo.ts'
import { Kit }                                           from '../../../lib/shared/preview/kit.ts'
import { PREVIEW }                                       from '../../../lib/shared/preview/schemas.ts'
import * as markup                                       from '../../common/markup.ts'
import { KIT, type Laid, SECOND, decoded, laid, worded } from '../../common/preview.ts'

const SPEC  = PREVIEW.halo
const TITLE = 'Inside the Station Catalog'
const CARD  = sectionCard(KIT, SECOND, TITLE)
/**
 * The words the card sets apart from the halo's letters, each set on its own.
 */
const WORDS    = worded(CARD).filter(words => [...words].length > 1)
/**
 * The image setting the monogram, which paints in the class `m`.
 */
const MONOGRAM = [...laid(CARD)]
  .find(element => element.props.src && decoded(element).includes('class="m"'))!
/**
 * A kit naming a host far longer than the one the site is served from.
 */
const LONG     = new Kit(KIT.faces, KIT.marks, { ...KIT.facts, host: 'a-longer-host.example.org' })

/**
 * Each letter of the halo, as the box turned to stand on its circle.
 */
const lettersOf = (kit: Kit): Laid[] => [...laid(sectionCard(kit, SECOND, TITLE))]
  .filter(element => element.props.style?.transformOrigin)

/**
 * The turn each letter of the halo takes, in degrees from the top.
 */
const turnsOf = (kit: Kit): number[] => lettersOf(kit)
  .map(element => markup.numbersOf(String(element.props.style!.transform))[0]!)

describe('the section card', () => {
  it('names the section’s place between rules over the title, counted against every section', () => {
    expect(WORDS[0]).toBe(`${SECOND.label.toUpperCase()} · SECTION 02 OF ${String(SECOND.total).padStart(2, '0')}`)
  })

  it('sets the page’s title beneath the breadcrumb, a line at a time', () => {
    expect(WORDS.slice(1).join(' ')).toBe(TITLE)
  })

  it('lights the monogram in the section’s color', () => {
    expect(decoded(MONOGRAM)).toContain(`.m{fill:${SECOND.hue}}`)
  })
})

describe('the halo’s lettering', () => {
  it('letters the host and the version, a letter at a time', () => {
    expect(lettersOf(KIT).map(element => worded(element).join(''))).toStrictEqual(
      [...`${KIT.facts.host} · version ${KIT.facts.version}`.toUpperCase()])
  })

  it('centers on the top of the halo', () => {
    const turns = turnsOf(KIT)
    expect(turns[0]! + turns.at(-1)!).toBeCloseTo(0, 0)
  })

  it('shrinks until it fits the sweep the halo allows', () => {
    const turns   = turnsOf(LONG)
    const [first] = lettersOf(LONG)
    expect(first!.props.style!.height).toBeLessThan(SPEC.letters.size)
    expect(turns.at(-1)! - turns[0]!).toBeLessThanOrEqual(SPEC.sweep)
  })
})
