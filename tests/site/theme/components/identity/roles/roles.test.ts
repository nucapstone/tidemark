// @vitest-environment happy-dom
import { written } from '@tidemark/kit/controls'
import { type VueWrapper, mount } from '@vue/test-utils'
import { wcagContrast } from 'culori'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'

import * as palette from '../../../../../../docs/.vitepress/lib/shared/identity/palette.ts'
import { WIDGETS } from '../../../../../../docs/.vitepress/lib/shared/identity/schemas.ts'
import { PAGED, Roles } from '../../../../../../docs/.vitepress/theme/components/identity/roles/roles.tsx'
import { stepOn } from '../../../../common/harness/controls.ts'
import { test } from '../../../../common/harness/mounting.ts'

/**
 * Takes the widget to a role by its dot.
 */
const choose = (widget: VueWrapper, role: string): Promise<void> =>
  widget.get(`[data-pagination-item][aria-label="${role}"]`).trigger('click')

/**
 * The roles' widget over a table standing for the region's own.
 */
const rolled = (): VueWrapper =>
  mount(
    {
      render: () => h(Roles, null, { default: () => [h('table', { class: 'tabled' })] })
    },
    { attachTo: document.body }
  )

/**
 * The words of the card shown, the rest being inert.
 */
const shown = (widget: VueWrapper): string => widget.get('[data-placing="now"]').text()

describe('the order and initial state of the roles', () => {
  it('pages through each named role in the order the identity page lists them', () => {
    expect(PAGED.map(meaning => meaning.role)).toStrictEqual([
      'cite',
      'deep',
      'elevated',
      'ink',
      'link',
      'page',
      'quiet',
      'raised',
      'rule',
      'sheer',
      'sunken',
      'tint'
    ])
  })

  test('opens on the first role, saying what it colors, with every other card inert', () => {
    const widget = rolled()
    expect(widget.get('[data-pagination-root] .caps').text()).toBe(`1 of ${PAGED.length} · ${PAGED[0]!.role}`)
    expect(shown(widget)).toContain(PAGED[0]!.says)
    expect(widget.findAll('[data-placing][inert]')).toHaveLength(PAGED.length - 1)
  })
})

describe('the roles’ deck', () => {
  test.each([
    { from: 1, going: -1, to: 0, turn: 'previous' },
    { from: 0, going: 1, to: 1, turn: 'next' }
  ])('steps from the role at $from to the one at $to on its $turn turn', async ({ from, going, to, turn }) => {
    const widget = rolled()
    await choose(widget, PAGED[from]!.role)
    await widget.get(`[data-pagination-${turn}-trigger]`).trigger('click')
    expect(shown(widget)).toContain(PAGED[to]!.says)
    expect(widget.get('[data-placing="left"]').text()).toContain(PAGED[from]!.says)
    expect(widget.get('[data-deck]').attributes('style')).toContain(`--tm-going: ${going};`)
  })

  test('takes a reader to a role by its dot, each named for its role, moving the deck toward it', async () => {
    const widget = rolled()
    expect(widget.findAll('[data-pagination-item]').map(dot => dot.attributes('aria-label'))).toStrictEqual(
      PAGED.map(meaning => meaning.role)
    )
    await choose(widget, PAGED[4]!.role)
    expect(shown(widget)).toContain(PAGED[4]!.says)
    await choose(widget, PAGED[3]!.role)
    expect(shown(widget)).toContain(PAGED[3]!.says)
    expect(widget.get('[data-deck]').attributes('style')).toContain('--tm-going: -1;')
  })

  test('folds the region’s table shut beneath the widget', () => {
    const details = rolled().get('[data-roles] > details')
    expect([
      details.attributes('open'),
      details.get('summary').text(),
      details.find('table.tabled').exists()
    ]).toStrictEqual([undefined, 'Every value as a table', true])
  })
})

describe('the roles’ cards', () => {
  test.each([
    { role: 'link', takes: ['toronto-deep', 'toronto-pale'], words: true },
    { role: 'rule', takes: ['muted 40%', 'muted 30%'], words: false },
    { role: 'page', takes: ['ground', 'dark'], words: false }
  ])('gives $role a line for each scheme, naming the color it takes there', async ({ role, takes, words }) => {
    const widget = rolled()
    await choose(widget, role)
    const lines = widget.get('[data-placing="now"]').findAll('[data-line]')
    expect(lines.map(line => line.get('code').text())).toStrictEqual(takes)
    expect(lines.map(line => line.find('[data-ratio]').exists())).toStrictEqual([words, words])
  })

  test('gives a role setting words the contrast it keeps on each scheme’s page', async () => {
    const widget = rolled()
    await choose(widget, 'quiet')
    expect(
      widget
        .get('[data-placing="now"]')
        .findAll('[data-ratio]')
        .map(ratio => ratio.text())
    ).toStrictEqual(
      palette.SCHEMES.map(scheme =>
        written(wcagContrast(palette.shadeOf('quiet', scheme), palette.shadeOf('page', scheme)))
      )
    )
  })
})

describe('the roles’ pages', () => {
  test.each(PAGED.map(meaning => meaning.role))('marks what %s colors on both pages', async role => {
    const widget = rolled()
    await choose(widget, role)
    const lit = widget
      .findAll('[data-mock]')
      .map(page => page.findAll('[data-lit]').map(part => part.attributes('data-role')))
    expect(lit[0]!.length).toBeGreaterThan(0)
    expect(lit).toStrictEqual([lit[0], lit[0]])
    expect(new Set(lit[0])).toStrictEqual(new Set([role]))
  })

  test('sets every role it pages through somewhere on each page, in that role', () => {
    const set = rolled()
      .findAll('[data-mock]')
      .map(page => new Set(page.findAll('[data-role]').map(part => part.attributes('data-role'))))
    expect(set).toStrictEqual(palette.SCHEMES.map(() => new Set(PAGED.map(meaning => meaning.role))))
  })

  test('draws the pages as a picture a screen reader skips, each declaring its scheme’s roles', () => {
    const pages = rolled().findAll('[data-mock]')
    expect(pages.map(page => page.attributes('aria-hidden'))).toStrictEqual(['true', 'true'])
    expect(pages.map(page => page.attributes('style'))).toStrictEqual(
      palette.SCHEMES.map(scheme =>
        expect.stringContaining(`--tm-page: ${palette.swatch(palette.ROLES.page[scheme])};`)
      )
    )
  })
})

describe('the seam between the roles’ pages', () => {
  test('moves the seam where the page is pressed, sweeping there, and follows a drag directly', async () => {
    const widget = rolled()
    const seam = widget.get('[data-seam]')
    vi.spyOn(seam.element, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: 400, x: 100 }))
    await seam.trigger('pointerdown', { button: 0, clientX: 200, pointerId: 1 })
    const knob = () => widget.get('[data-knob]').attributes('style')
    expect([knob(), seam.attributes('data-sweeping')]).toStrictEqual([expect.stringContaining('left: 25%;'), ''])
    await seam.trigger('pointermove', { clientX: 400, pointerId: 1 })
    expect([knob(), seam.attributes('data-sweeping'), seam.attributes('data-dragging')]).toStrictEqual([
      expect.stringContaining('left: 75%;'),
      undefined,
      ''
    ])
  })

  test('steps the seam with the keys, naming how much of each page shows', async () => {
    const knob = rolled().get('[role=slider]')
    const at = WIDGETS.roles.seam.at - WIDGETS.roles.seam.step
    await stepOn(knob, 'ArrowLeft')
    expect(knob.attributes('aria-valuetext')).toBe(`${at}% light, ${100 - at}% dark`)
  })

  test('leaves the seam where it stands on a page not yet laid out', async () => {
    const widget = rolled()
    await widget.get('[data-seam]').trigger('pointerdown', { button: 0, clientX: 200, pointerId: 1 })
    expect(widget.get('[role=slider]').attributes('aria-valuenow')).toBe(String(WIDGETS.roles.seam.at))
  })
})
