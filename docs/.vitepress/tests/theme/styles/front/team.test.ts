import { describe, expect, it } from 'vitest'

import { PARTIES } from '../../../../theme/components/front/team/parties.ts'
import { sheetAt } from '../../../common/sheet/written.ts'

/**
 * The counts a delay multiplies the site's pauses by, which the sheet parks in
 * properties of its own.
 */
const COUNTS = ['--tm-team-dealt', '--tm-team-legs', '--tm-team-step', '--tm-team-swapped']
/**
 * The sheet the team section is styled by.
 */
const SHEET = sheetAt('front/team.css')
/**
 * Every declaration the sheet writes, under any query.
 */
const DECLARED = [...SHEET.rules, ...SHEET.media.flatMap(media => media.rules)].flatMap(rule => rule.declared)
/**
 * The rules dimming every party but the one the badge reads out.
 */
const DIMMED = SHEET.rules
  .filter(rule => rule.declared.some(one => one.name === 'opacity' && one.amount === 0.4))
/**
 * Every custom property the sheet declares.
 */
const OWN = DECLARED.filter(one => one.name.startsWith('--'))
/**
 * Every custom property a transition the sheet sets reads.
 */
const TIMED = DECLARED.filter(one => one.name.startsWith('transition')).flatMap(one => one.reads)

describe('the team section’s motion', () => {
  it('parks no time in a property of its own, only the counts its delays multiply the pauses by', () => {
    const timing = OWN.flatMap(one => one.reads).filter(read => /^--tm-(?:pause|time)-/u.test(read))
    expect([OWN.flatMap(one => one.times), timing, SHEET.times]).toStrictEqual([[], [], []])
  })

  it('reads every delay and duration it sets from the site’s pauses and times, and the counts', () => {
    expect(new Set(TIMED.filter(read => !/^--tm-(?:glide$|pause-|time-)/u.test(read))))
      .toStrictEqual(new Set(COUNTS))
  })

  it('sets every leg, deal, and swap off at once for a reader who prefers reduced motion', () => {
    const reduced = SHEET.media
      .filter(media => media.queries.flat().some(one => one.includes('reduced-motion')))
    expect(reduced.flatMap(media => media.rules).flatMap(rule => rule.declared)
      .map(one => [one.name, one.amount])).toStrictEqual([['--tm-team-legs', 0]])
  })
})

describe('the badge’s rim', () => {
  it('reads out the affiliation at rest and each party while it is held or lit', () => {
    const shown = SHEET.attributes.filter(one => one.name === 'data-say').map(one => one.value)
    expect(shown).toStrictEqual(['rest', ...PARTIES.map((_, at) => String(at))])
  })
})

describe('a party held or lit', () => {
  it('strikes its name at weight 760 in the brand’s hue and draws its rule', () => {
    const held = SHEET.declaredFor('tm-team-member', 'tm-disk-name')
    expect([held['font-weight']?.values, held.fill?.reads]).toStrictEqual([['760'], ['--vp-c-brand-2']])
    expect(SHEET.declaredFor('tm-team-member', 'tm-disk-rule')['stroke-dashoffset']?.values)
      .toStrictEqual(['0px'])
  })

  it('dims every other party’s rim and drawing while the badge reads out one', () => {
    expect(DIMMED.flatMap(rule => rule.lacked).map(({ name, value }) => [name, value]))
      .toStrictEqual([['data-said', 'rest'], ['data-held', undefined], ['data-lit', undefined]])
  })
})

describe('a coin’s drawing', () => {
  it('lays each drawing on the page’s light ground in both schemes, so it reads the same in each', () => {
    const repainted = SHEET.media.filter(media => media.schemed).flatMap(media => media.rules)
      .filter(rule => rule.names('tm-disk-paper'))
    expect([SHEET.declaredFor('tm-disk-paper').fill?.reads, repainted]).toStrictEqual([['--tm-ground'], []])
    expect(SHEET.rules.filter(rule => rule.names('tm-disk-paper')).map(rule => rule.classes))
      .toStrictEqual([['tm-disk-paper']])
  })
})

describe('a teammate’s coin turning over', () => {
  it('lets a mark answer the pointer only once its coin has landed', () => {
    const moving = SHEET.rules.filter(rule => rule.names('tm-team-member', 'tm-disk-link'))
    expect(moving.map(rule => rule.attributes.map(one => one.name)))
      .toStrictEqual(moving.map(() => ['data-landed']))
  })

  it('hides each face of a coin from behind, so it turns over onto its back', () => {
    expect(SHEET.declaredFor('tm-team-front')['backface-visibility']?.values).toStrictEqual(['hidden'])
  })

  it('inks each mark as the coins’ names are inked', () => {
    expect(SHEET.declaredFor('tm-disk-glyph').color?.reads).toStrictEqual(['--vp-c-text-1'])
  })
})

describe('the marks on a turned coin', () => {
  it('takes the pointer over the still circle about each mark', () => {
    expect(SHEET.declaredFor('tm-disk-reach')['pointer-events']?.values).toStrictEqual(['all'])
  })

  it('glides the mark pointed at to the middle and grows it, and steps the other aside smaller', () => {
    const moved = SHEET.rules.filter(rule => rule.names('tm-team-member', 'tm-disk-link'))
      .flatMap(rule => rule.declared)
      .filter(one => one.name.startsWith('--tm-mark-'))
      .map(one => [one.name, one.reads])
    expect(moved).toStrictEqual([
      ['--tm-mark-shift', ['--tm-mark-to']], ['--tm-mark-size', ['--tm-mark-grown']],
      ['--tm-mark-shift', ['--tm-mark-aside']], ['--tm-mark-size', ['--tm-mark-kept']]
    ])
  })

  it('waits the hold before the marks set off, and a reach before they set back', () => {
    expect(new Set(TIMED.filter(read => /^--tm-pause-(?:hold|reach)$/u.test(read))))
      .toStrictEqual(new Set(['--tm-pause-hold', '--tm-pause-reach']))
  })
})
