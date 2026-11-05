import values                                 from '@tidemark/kit/manifest.json' with { type: 'json' }
import { type Rgb, blend, rgb, wcagContrast } from 'culori'
import { describe, expect, it }               from 'vitest'

import * as palette      from '../../../../lib/shared/identity/palette.ts'
import type { Declared } from '../../../common/sheet/declared.ts'
import { sheetAt }       from '../../../common/sheet/written.ts'

/**
 * The sheet setting the list of sources and the line of sources beneath a
 * drawing, as the build reads it.
 */
const SHEET = sheetAt('doc/sources.css')

/**
 * The share of the citation's hue each ground of the list lays over the page,
 * the page itself laying none.
 */
const GROUNDS = {
  band  : values.properties['tint-band'],
  cloth : values.properties['tint-cloth'],
  page  : '0%',
  wash  : values.properties['tint-card']
}

/**
 * Each pairing of a role setting words or marks with a ground the list sets it
 * on, under every scheme.
 */
const PAIRINGS = palette.SCHEMES.flatMap(scheme => [
  ...(Object.keys(GROUNDS) as (keyof typeof GROUNDS)[])
    .map(ground => ({ ground, role: 'ink', scheme } as const)),
  ...(['page', 'wash'] as const)
    .flatMap(ground => (['cite', 'link'] as const).map(role => ({ ground, role, scheme })))
])

/**
 * Each declaration of every rule naming `named`.
 */
const declarationsOf = (named: string): Declared[] => SHEET.rules
  .filter(rule => rule.names(named))
  .flatMap(rule => rule.declared)

/**
 * The rule setting the list, and the rule setting the wash behind an entry
 * beside the rule setting the entry, each in the order the sheet sets them.
 */
const LIST     = SHEET.rules.find(rule => rule.names('footnotes'))
const [, WASH] = SHEET.rules.filter(rule => rule.names('footnote-item'))

/**
 * The rules setting what shows on an entry a reader jumps to.
 */
const JUMPED = SHEET.rules.filter(rule => rule.states.includes('target'))

/**
 * The rules setting an entry's names while a reader jumps to the entry or a
 * pointer rests on it.
 */
const NAMES = SHEET.rules.filter(rule => rule.names('tm-source-who') && rule.states.length > 0)

/**
 * The ground `name` under `scheme`, the citation's hue laid over the page at
 * the share the kit's sheet mixes it at.
 */
const groundOf = (name: keyof typeof GROUNDS, scheme: palette.Scheme): Rgb => blend([
  palette.shadeOf('page', scheme),
  { ...rgb(palette.shadeOf('cite', scheme))!, alpha: Number(GROUNDS[name].replace('%', '')) / 100 }
])

describe('the number a page cites a source by', () => {
  it('stands upright wherever it sits, whatever the words around it are set in', () => {
    const styles = declarationsOf('footnote-ref').filter(one => one.name === 'font-style')
    expect(styles.map(one => one.keyword)).toStrictEqual(['normal'])
  })

  it('clears every rule the reset sets on a superscript, leaving no offset that does nothing', () => {
    const set = declarationsOf('footnote-ref')
    expect([SHEET.declaredFor('footnote-ref').all?.values, set.filter(one => ['position', 'top'].includes(one.name))])
      .toStrictEqual([['unset'], []])
  })
})

describe('the list of sources', () => {
  it('runs one staff of the citation’s hue down the whole list, on the page’s ground', () => {
    const { 'border-left': staff, background } = LIST!.setting
    expect([staff?.reads, background?.reads]).toStrictEqual([['--tm-pennant-staff', '--tm-cite'], ['--tm-page']])
  })

  it('hides the rule the footnote plugin writes ahead of it', () => {
    expect(SHEET.declaredFor('footnotes-sep').display?.values).toStrictEqual(['none'])
  })

  it('hangs an entry’s words from the staff past the room the entry’s pennant takes back', () => {
    const words = SHEET.rules.find(rule => rule.names('footnote-item', 'p'))!
    expect(words.declared.filter(one => one.name === 'padding-left').map(one => one.reads))
      .toStrictEqual([['--tm-pennant-room']])
  })

  it('gives each back arrow room at least as wide and as tall as WCAG 2.2 sets for a target', () => {
    const arrow = SHEET.declaredFor('footnote-backref')
    expect([arrow['min-inline-size']?.reads, arrow['line-height']?.reads])
      .toStrictEqual([['--tm-space-24'], ['--tm-space-24']])
    expect(values.spaces).toContain(24)
  })

  it.each(['tm-source-quote', 'tm-source-stop'])('keeps each %s out of view, taking no room', name => {
    expect(SHEET.declaredFor(name).display?.values).toStrictEqual(['none'])
  })

  it('stands the title on a line of its own', () => {
    expect(SHEET.declaredFor('tm-source-title').display?.types).toStrictEqual(['block', 'flow'])
  })

  it('sets the volume and the pages on one line, in figures of one width', () => {
    const issue = SHEET.declaredFor('tm-source-issue')
    expect([issue['white-space']?.values, issue['font-variant-numeric']?.values])
      .toStrictEqual([['nowrap'], ['tabular-nums']])
  })
})

describe('an entry a reader jumps to', () => {
  it('moves no word, setting nothing but what shows on the entry', () => {
    expect([...new Set(JUMPED.flatMap(rule => rule.declared.map(one => one.name)))].toSorted())
      .toStrictEqual(['background', 'opacity', 'outline'])
  })

  it('keeps its long swallowtail of the wash clear until the jump, deepening its names to the band', () => {
    const { background, opacity } = WASH!.setting
    expect([background?.reads, opacity?.amount]).toStrictEqual([['--tm-cite-wash'], 0])
    expect(NAMES.map(rule => [rule.states, rule.reads]))
      .toStrictEqual([[['target'], ['--tm-cite-band']], [['hover'], ['--tm-cite-band']]])
  })
})

describe('the back arrow to the citation a reader followed', () => {
  it('fills with the hue and sets its arrow in the page’s ground, changing nothing that takes room', () => {
    const marked = SHEET.rules.filter(rule => rule.names('footnote-backref'))
      .filter(rule => rule.attributes.some(one => one.name === 'aria-current'))
    expect(marked.flatMap(rule => rule.declared.map(one => [one.name, one.reads])))
      .toStrictEqual([['color', ['--tm-page']], ['background', ['--tm-cite']]])
  })
})

describe('the contrast of the list', () => {
  it.each(PAIRINGS)(
    'holds $role on the $ground at the AA ratio under $scheme',
    ({ ground, role, scheme }) => {
      expect(wcagContrast(palette.shadeOf(role, scheme), groundOf(ground, scheme)))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.text)
    }
  )

  it.each(palette.SCHEMES)('holds the page’s color on the hue at the AA ratio under %s', scheme => {
    expect(wcagContrast(palette.shadeOf('page', scheme), palette.shadeOf('cite', scheme)))
      .toBeGreaterThanOrEqual(palette.CONTRASTS.text)
  })
})
