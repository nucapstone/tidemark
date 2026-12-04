// @vitest-environment happy-dom
import values                                 from '@tidemark/kit/manifest.json' with { type: 'json' }
import { mount }                              from '@vue/test-utils'
import { type Rgb, blend, rgb, wcagContrast } from 'culori'
import { describe, expect, it }               from 'vitest'

import { contoursAt, inkAt } from '../../../../../../docs/.vitepress/lib/shared/front/contours/contours.ts'
import { DEPTHS }            from '../../../../../../docs/.vitepress/lib/shared/front/contours/schemas.ts'
import * as palette          from '../../../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { WIDGETS }           from '../../../../../../docs/.vitepress/lib/shared/identity/schemas.ts'
import { MARKER, mockPage }  from '../../../../../../docs/.vitepress/theme/components/identity/roles/mock-page.tsx'
import { test }              from '../../../../common/harness/mounting.ts'

/**
 * Every role whose declaration files it as words.
 */
const TEXTS  = (Object.keys(palette.ROLES) as palette.RoleName[])
  .filter(role => palette.ROLES[role].kind === 'text')
/**
 * Every role setting words that the marker lies behind, meaning all but the
 * link, which it runs beneath as its underline, since the link reads at
 * little more than WCAG asks of text on the light page.
 */
const WASHED = TEXTS.filter(role => role !== 'link')

/**
 * The share of its hue the marker lays behind words, as the wash its parts
 * name.
 */
const WORDS = Number(/wash-hue\/(?<share>\d+)/u.exec(MARKER({ lit: true }).words())!.groups!.share)

/**
 * The ground a word on either mock page sits on while the marker lies behind
 * it, the page under `scheme` with the marker's hue laid over it at the share
 * the marker lays behind words.
 */
const marked = (scheme: palette.Scheme): Rgb => blend([
  palette.shadeOf('page', scheme),
  { ...rgb(palette.shadeOf(WIDGETS.roles.marker.hue, scheme))!, alpha: WORDS / 100 }
])

describe('the water beneath a role’s page', () => {
  test('draws each line at the stroke weight the site declares for it, as the front page draws it', () => {
    const widths = mount({ render: () => mockPage('page', 'light') }).get('[data-water]').findAll('path')
      .map(line => line.element.style.getPropertyValue('stroke-width'))
    expect(widths).toStrictEqual(contoursAt(0, 0).map((_, index) => palette.declared(`stroke-${inkAt(index).width}`)))
  })

  test('sets each line on a declared opacity', () => {
    const shown = mount({ render: () => mockPage('page', 'light') }).get('[data-water]').findAll('path')
      .map(line => line.element.style.getPropertyValue('opacity'))
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.filter(one => !one.startsWith('var(--tm-opacity-'))).toStrictEqual([])
  })

  test('draws the water from stroke weights the site declares', () => {
    expect(values.strokes).toEqual(expect.arrayContaining([DEPTHS.ink.lead.width, DEPTHS.ink.rest.width]))
  })
})

describe('the marker behind words', () => {
  // Each role setting words keeps the ratio WCAG asks of text on its page with the marker lying behind it.
  it.each(palette.SCHEMES.flatMap(scheme => WASHED.map(text => ({ scheme, text }))))(
    'holds $text at the AA ratio over the marker on the $scheme page',
    ({ scheme, text }) => {
      expect(wcagContrast(palette.shadeOf(text, scheme), marked(scheme)))
        .toBeGreaterThanOrEqual(palette.CONTRASTS.text)
    }
  )

  it('leaves out only the link, which no wash lies behind', () => {
    expect(new Set(TEXTS).difference(new Set(WASHED))).toStrictEqual(new Set(['link']))
  })
})
