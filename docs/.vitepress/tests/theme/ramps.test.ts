// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                      from 'vitest'
import { h }                                     from 'vue'

import { contrast }               from '../../lib/shared/color.ts'
import { WIDGETS }                from '../../lib/shared/identity-schemas.ts'
import * as palette               from '../../lib/shared/palette.ts'
import { DURATIONS }              from '../../lib/shared/timing.ts'
import { Ramps }                  from '../../theme/components/ramps.ts'
import { asking, resizing, test } from '../common/mounting.ts'

/**
 * How wide the page lays the bar out.
 */
const WIDE = 400

/**
 * Where a step stands along the bar, as the style the knot or a tick writes.
 */
const along = (token: palette.PaletteName): string =>
  `--tm-ramps-at: ${Math.round(palette.ALONG[token] / 100 * WIDE)}px;`

/**
 * The words the card shows, leaving out those on their way out.
 */
const card = (widget: VueWrapper): string =>
  widget.findAll('.tm-ramps-card .tm-ramps-slot span:not([aria-hidden])').map(slot => slot.text()).join(' | ')

/**
 * Picks a shade of the open row by the name it goes by.
 */
const pick = (widget: VueWrapper, token: palette.PaletteName): Promise<void> =>
  widget.get(`.tm-picker-picked .tm-picker-shade[aria-label="${palette.NAMES[token]}"]`).trigger('click')

/**
 * The ramps' widget over a table standing for the region's own, on a page
 * that lays its bar out `WIDE`, whose transitions run as the site's do where
 * `stubs` leaves them whole.
 */
async function ramped(stubs = true): Promise<VueWrapper> {
  const resize = resizing()
  const widget = mount({
    render: () => h(Ramps, null, { default: () => [h('table', { class: 'tabled' })] })
  }, { attachTo: document.body, global: { stubs: { transition: stubs } } })
  await resize(WIDE)
  return widget
}

/**
 * The frames and the length of the last repaint the swatch began, which
 * paints over any begun before it.
 */
function repainted(widget: VueWrapper): { frames: string[], length: unknown, offsets: unknown[] } {
  const running = widget.get('.tm-ramps-swatch').element.getAnimations().at(-1)
  const effect  = running!.effect as KeyframeEffect
  return {
    frames  : effect.getKeyframes().map(frame => String(frame.backgroundColor)),
    length  : effect.getTiming().duration,
    offsets : effect.getKeyframes().map(frame => frame.offset)
  }
}

describe('the ramps’ card', () => {
  test('opens on its starting step, naming it beside its hex and its mix', async () => {
    const widget = await ramped()
    const start  = WIDGETS.ramps.start
    expect(card(widget)).toBe([
      palette.STEPS[start as keyof typeof palette.STEPS].name,
      palette.PALETTE[start],
      palette.NAMES[start],
      palette.RECIPES[start]
    ].join(' | '))
    expect(widget.get('.tm-picker-picked .tm-picker-shade[aria-checked=true]').attributes('aria-label'))
      .toBe(palette.NAMES[start])
  })

  test('gives a meter the contrast the step keeps on each scheme’s page', async () => {
    const widget = await ramped()
    const hex    = palette.PALETTE[WIDGETS.ramps.start]
    const meters = widget.findAll('.tm-ramps-card [role=meter]')
    expect(meters.map(meter => Number(meter.attributes('aria-valuenow'))))
      .toStrictEqual(palette.SCHEMES.map(scheme => contrast(hex, palette.shadeOf('page', scheme)).ratio))
  })

  test('takes the card to a shade picked in the open row, a declared color as declared', async () => {
    const widget = await ramped()
    await pick(widget, 'toronto')
    expect(card(widget)).toBe(['base', '#5069ad', 'Toronto', 'As declared'].join(' | '))
  })

  test('takes the card to a step picked by its point on the curve', async () => {
    const widget = await ramped()
    await widget.findAll('.tm-curve-point')[0]!.trigger('click')
    expect(card(widget)).toContain(palette.NAMES[palette.LADDERS.toronto[0]!])
  })

})

describe('a reader of the ramps’ card', () => {
  test('hides the words on their way out from a screen reader while the new ones settle', async () => {
    const widget = await ramped(false)
    await pick(widget, 'toronto')
    const named  = widget.findAll('.tm-ramps-name > span')
    expect(named.map(words => [words.text(), words.attributes('aria-hidden')]))
      .toStrictEqual([[palette.NAMES[WIDGETS.ramps.start], 'true'], ['Toronto', undefined]])
  })

  test.each([
    { copied: palette.EXPRESSIONS[WIDGETS.ramps.start], token: WIDGETS.ramps.start },
    { copied: palette.PALETTE.toronto,          token: 'toronto'   }
  ] as const)('copies the CSS that derives $token, and says so', async ({ copied, token }) => {
    const widget = await ramped()
    await pick(widget, token)
    await flushPromises()
    await widget.get('.tm-ramps-copy').trigger('click')
    await flushPromises()
    expect(await navigator.clipboard.readText()).toBe(copied)
    expect(widget.get('.tm-ramps-copy').text()).toBe('Copied')
  })
})

describe('the ramps’ repaint', () => {
  test('drains a step that keeps less than all its chroma through its whole mix', async () => {
    const widget = await ramped()
    await pick(widget, 'toronto-mid')
    await pick(widget, 'toronto-haze')
    const { frames, length, offsets } = repainted(widget)
    expect(frames.slice(1)).toStrictEqual([palette.PALETTE['toronto-mid'], palette.PALETTE['toronto-haze']])
    expect([length, offsets[1]]).toStrictEqual([WIDGETS.ramps.drain.length, WIDGETS.ramps.drain.at])
  })

  test('glides a step that keeps all its chroma straight to its color', async () => {
    const widget = await ramped()
    await pick(widget, 'toronto-pale')
    const { frames, length } = repainted(widget)
    expect([frames.at(-1), frames.length, length])
      .toStrictEqual([palette.PALETTE['toronto-pale'], 2, DURATIONS.settle])
  })

  test('lands a pick at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const widget = await ramped()
    await pick(widget, 'toronto-pale')
    expect(widget.get('.tm-ramps-swatch').element.getAnimations()).toStrictEqual([])
  })
})

describe('the ramps’ bar', () => {
  test('sets the knot and each tick at its step’s place along the bar, in whole pixels', async () => {
    const widget = await ramped()
    expect(widget.get('.tm-ramps-knot').attributes('style')).toContain(along(WIDGETS.ramps.start))
    expect(widget.findAll('.tm-ramps-tick:not(.tm-ramps-gone)').map(tick => tick.attributes('style')))
      .toStrictEqual(palette.LADDERS.toronto.map(token => expect.stringContaining(along(token))))
  })

  test('rings the tick of the color itself and fades those past the end of a shorter ladder', async () => {
    const widget = await ramped()
    await widget.findAll('.tm-picker-color').find(color => color.attributes('aria-label') === 'Celadon')!
      .trigger('click')
    expect(widget.findAll('.tm-ramps-tick:not(.tm-ramps-gone)')).toHaveLength(palette.LADDERS.celadon.length)
    expect(widget.findAll('.tm-ramps-root')).toHaveLength(1)
    expect(widget.get('.tm-ramps-rule').attributes('style')).toContain(palette.PALETTE.celadon)
  })

  test('holds the knot and the ticks still as the page lays the bar out anew', async () => {
    const resize = resizing()
    const widget = mount(Ramps, { attachTo: document.body })
    await resize(WIDE)
    await pick(widget, 'toronto-pale')
    expect(widget.find('.tm-ramps-still').exists()).toBe(false)
    await resize(WIDE / 2)
    expect(widget.find('.tm-ramps-still').exists()).toBe(true)
  })
})

describe('the ramps’ widget over its table', () => {
  test('folds the region’s table shut beneath the widget', async () => {
    const details = (await ramped()).get('.tm-ramps > details')
    expect([details.attributes('open'), details.get('summary').text(), details.find('table.tabled').exists()])
      .toStrictEqual([undefined, 'Every value as a table', true])
  })

  test('sets no fold where it stands over no table', () => {
    expect(mount(Ramps).find('details').exists()).toBe(false)
  })
})
