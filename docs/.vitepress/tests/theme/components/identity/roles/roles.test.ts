// @vitest-environment happy-dom
import { written }                            from '@tidemark/kit/controls'
import { type VueWrapper, mount }             from '@vue/test-utils'
import { type Rgb, blend, rgb, wcagContrast } from 'culori'
import { describe, expect, it, vi }           from 'vitest'
import { h }                                  from 'vue'

import * as palette     from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }      from '../../../../../lib/shared/identity/schemas.ts'
import { PAGED, Roles } from '../../../../../theme/components/identity/roles/roles.ts'
import { stepOn }       from '../../../../common/harness/controls.ts'
import { test }         from '../../../../common/harness/mounting.ts'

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
 * Takes the widget to a role by its dot.
 */
const choose = (widget: VueWrapper, role: string): Promise<void> =>
  widget.get(`[data-pagination-item][aria-label="${role}"]`).trigger('click')

/**
 * The ground a word on either mock page sits on while the marker lies behind
 * it, the page under `scheme` with the marker's hue laid over it at the share
 * the marker lays behind words.
 */
const marked = (scheme: palette.Scheme): Rgb => blend([
  palette.shadeOf('page', scheme),
  { ...rgb(palette.shadeOf(WIDGETS.roles.marker.hue, scheme))!, alpha: WIDGETS.roles.marker.words / 100 }
])

/**
 * The roles' widget over a table standing for the region's own.
 */
const rolled = (): VueWrapper => mount({
  render: () => h(Roles, null, { default: () => [h('table', { class: 'tabled' })] })
}, { attachTo: document.body })

/**
 * The words of the card shown, the rest being inert.
 */
const shown = (widget: VueWrapper): string => widget.get('.tm-roles-now').text()

describe('the roles’ deck', () => {
  it('pages through each named role in the order the identity page lists them', () => {
    expect(PAGED.map(meaning => meaning.role)).toStrictEqual([
      'cited', 'deep', 'elevated', 'ink', 'link', 'page', 'quiet', 'raised', 'rule', 'sheer', 'sunken', 'tint'
    ])
  })

  test('opens on the first role, saying what it colors, with every other card inert', () => {
    const widget = rolled()
    expect(widget.get('[data-pagination-root] .tm-caps').text()).toBe(`1 of ${PAGED.length} · ${PAGED[0]!.role}`)
    expect(shown(widget)).toContain(PAGED[0]!.says)
    expect(widget.findAll('.tm-roles-card[inert]')).toHaveLength(PAGED.length - 1)
  })

  test.each([
    { from: 1, going: -1, to: 0, turn: 'prev' },
    { from: 0, going: 1,  to: 1, turn: 'next' }
  ])('steps from the role at $from to the one at $to on its $turn turn', async ({ from, going, to, turn }) => {
    const widget = rolled()
    await choose(widget, PAGED[from]!.role)
    await widget.get(`[data-pagination-${turn}-trigger]`).trigger('click')
    expect(shown(widget)).toContain(PAGED[to]!.says)
    expect(widget.get('.tm-roles-left').text()).toContain(PAGED[from]!.says)
    expect(widget.get('.tm-roles-deck').attributes('style')).toContain(`--tm-roles-going: ${going};`)
  })

  test('takes a reader to a role by its dot, each named for its role, moving the deck toward it', async () => {
    const widget = rolled()
    expect(widget.findAll('[data-pagination-item]').map(dot => dot.attributes('aria-label')))
      .toStrictEqual(PAGED.map(meaning => meaning.role))
    await choose(widget, PAGED[4]!.role)
    expect(shown(widget)).toContain(PAGED[4]!.says)
    await choose(widget, PAGED[3]!.role)
    expect(shown(widget)).toContain(PAGED[3]!.says)
    expect(widget.get('.tm-roles-deck').attributes('style')).toContain('--tm-roles-going: -1;')
  })

  test('folds the region’s table shut beneath the widget', () => {
    const details = rolled().get('.tm-roles > details')
    expect([details.attributes('open'), details.get('summary').text(), details.find('table.tabled').exists()])
      .toStrictEqual([undefined, 'Every value as a table', true])
  })
})

describe('the roles’ cards', () => {
  test.each([
    { role: 'link', takes: ['toronto-deep', 'toronto-pale'], words: true  },
    { role: 'rule', takes: ['muted 40%', 'muted 30%'], words: false },
    { role: 'page', takes: ['ground', 'dark'],         words: false }
  ])('gives $role a line for each scheme, naming the color it takes there', async ({
    role,
    takes,
    words
  }) => {
    const widget = rolled()
    await choose(widget, role)
    const lines  = widget.get('.tm-roles-now').findAll('.tm-roles-line')
    expect(lines.map(line => line.get('code').text())).toStrictEqual(takes)
    expect(lines.map(line => line.find('.tm-roles-ratio').exists())).toStrictEqual([words, words])
  })

  test('gives a role setting words the contrast it keeps on each scheme’s page', async () => {
    const widget = rolled()
    await choose(widget, 'quiet')
    expect(widget.get('.tm-roles-now').findAll('.tm-roles-ratio').map(ratio => ratio.text()))
      .toStrictEqual(palette.SCHEMES.map(scheme =>
        written(wcagContrast(palette.shadeOf('quiet', scheme), palette.shadeOf('page', scheme)))))
  })
})

describe('the roles’ pages', () => {
  test.each(PAGED.map(meaning => meaning.role))('marks what %s colors on both pages', async role => {
    const widget = rolled()
    await choose(widget, role)
    const lit    = widget.findAll('.tm-mock')
      .map(page => page.findAll('.tm-mark-lit').map(part => part.attributes('data-role')))
    expect(lit[0]!.length).toBeGreaterThan(0)
    expect(lit).toStrictEqual([lit[0], lit[0]])
    expect(new Set(lit[0])).toStrictEqual(new Set([role]))
  })

  test('sets every role it pages through somewhere on each page, in that role', () => {
    const set = rolled().findAll('.tm-mock').map(page => new Set(page.findAll('[data-role]')
      .map(part => part.attributes('data-role'))))
    expect(set).toStrictEqual(palette.SCHEMES.map(() => new Set(PAGED.map(meaning => meaning.role))))
  })

  test('draws the pages as a picture a screen reader skips, each declaring its scheme’s roles', () => {
    const pages = rolled().findAll('.tm-mock')
    expect(pages.map(page => page.attributes('aria-hidden'))).toStrictEqual(['true', 'true'])
    expect(pages.map(page => page.attributes('style'))).toStrictEqual(palette.SCHEMES.map(scheme =>
      expect.stringContaining(`--tm-page: ${palette.swatch(palette.ROLES.page[scheme])};`)))
  })
})

describe('the seam between the roles’ pages', () => {
  test('moves the seam where the page is pressed, sweeping there, and follows a drag directly', async () => {
    const widget = rolled()
    const seam   = widget.get('.tm-roles-seam')
    vi.spyOn(seam.element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 400, x: 100 }))
    await seam.trigger('pointerdown', { button: 0, clientX: 200, pointerId: 1 })
    expect([seam.attributes('style'), seam.classes('tm-roles-sweeping')])
      .toStrictEqual([expect.stringContaining('--tm-roles-cut: 25%;'), true])
    await seam.trigger('pointermove', { clientX: 400, pointerId: 1 })
    expect([seam.attributes('style'), seam.classes('tm-roles-sweeping'), seam.classes('tm-roles-dragging')])
      .toStrictEqual([expect.stringContaining('--tm-roles-cut: 75%;'), false, true])
  })

  test('steps the seam with the keys, naming how much of each page shows', async () => {
    const knob = rolled().get('[role=slider]')
    const at   = WIDGETS.roles.seam.at - WIDGETS.roles.seam.step
    await stepOn(knob, 'ArrowLeft')
    expect(knob.attributes('aria-valuetext')).toBe(`${at}% light, ${100 - at}% dark`)
  })

  test('leaves the seam where it stands on a page not yet laid out', async () => {
    const widget = rolled()
    await widget.get('.tm-roles-seam').trigger('pointerdown', { button: 0, clientX: 200, pointerId: 1 })
    expect(widget.get('[role=slider]').attributes('aria-valuenow')).toBe(String(WIDGETS.roles.seam.at))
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
