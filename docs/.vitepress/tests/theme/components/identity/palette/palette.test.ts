// @vitest-environment happy-dom
import { type VueWrapper, flushPromises, mount } from '@vue/test-utils'
import { describe, expect }                      from 'vitest'
import { h }                                     from 'vue'

import { DURATIONS }              from '../../../../../lib/shared/drawing/timing.ts'
import { contrast }               from '../../../../../lib/shared/identity/color.ts'
import * as palette               from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }                from '../../../../../lib/shared/identity/schemas.ts'
import { Palette }                from '../../../../../theme/components/identity/palette/palette.ts'
import { asking, resizing, test } from '../../../../common/harness/mounting.ts'

/**
 * How wide the page lays the bar out.
 */
const WIDE = 400

/**
 * Where a color or a ramp step stands along the bar, as the style the knot or a
 * tick writes.
 */
const along = (token: palette.PaletteName): string =>
  `--tm-palette-at: ${Math.round(palette.ALONG[token] / 100 * WIDE)}px;`

/**
 * The words the card shows, leaving out those on their way out.
 */
const card = (widget: VueWrapper): string =>
  widget.findAll('.tm-palette-card .tm-palette-slot span:not([aria-hidden])').map(slot => slot.text()).join(' | ')

/**
 * The words of the one note the card's foot shows, the rest being inert.
 */
const note = (widget: VueWrapper): string => widget.get('.tm-palette-card .tm-stack-now').text()

/**
 * Picks a shade of the open row by the name it goes by.
 */
const pick = (widget: VueWrapper, token: palette.PaletteName): Promise<void> =>
  widget.get(`.tm-picker-picked .tm-picker-shade[aria-label="${palette.NAMES[token]}"]`).trigger('click')

/**
 * The palette's widget over a table standing for the region's own, on a page
 * that lays its bar out `WIDE`, whose transitions run as the site's do where
 * `stubs` leaves them whole.
 */
async function opened(stubs = true): Promise<VueWrapper> {
  const resize = resizing()
  const widget = mount({
    render: () => h(Palette, null, { default: () => [h('table', { class: 'tabled' })] })
  }, { attachTo: document.body, global: { stubs: { transition: stubs } } })
  await resize(WIDE)
  return widget
}

/**
 * The frames and the length of the last repaint the swatch began, which
 * paints over any begun before it.
 */
function repainted(widget: VueWrapper): { frames: string[], length: unknown, offsets: unknown[] } {
  const running = widget.get('.tm-palette-swatch').element.getAnimations().at(-1)
  const effect  = running!.effect as KeyframeEffect
  return {
    frames  : effect.getKeyframes().map(frame => String(frame.backgroundColor)),
    length  : effect.getTiming().duration,
    offsets : effect.getKeyframes().map(frame => frame.offset)
  }
}

describe('the palette’s card', () => {
  test('opens on its starting ramp step, naming it beside its hex and its mix', async () => {
    const widget = await opened()
    const start  = WIDGETS.palette.start
    expect(card(widget)).toBe([
      palette.RAMP_STEPS[start as keyof typeof palette.RAMP_STEPS].name,
      palette.PALETTE[start],
      palette.NAMES[start],
      palette.RECIPES[start]
    ].join(' | '))
    expect(widget.get('.tm-picker-picked .tm-picker-shade[aria-checked=true]').attributes('aria-label'))
      .toBe(palette.NAMES[start])
  })

  test('gives a meter the contrast the ramp step keeps on each scheme’s page', async () => {
    const widget = await opened()
    const hex    = palette.PALETTE[WIDGETS.palette.start]
    const meters = widget.findAll('.tm-palette-card [role=meter]')
    expect(meters.map(meter => Number(meter.attributes('aria-valuenow'))))
      .toStrictEqual(palette.SCHEMES.map(scheme => Number(contrast(hex, palette.shadeOf('page', scheme)).ratio.toFixed(2))))
  })

  test('takes the card to a shade picked in the open row, a declared color as declared', async () => {
    const widget = await opened()
    await pick(widget, 'toronto')
    expect(card(widget)).toBe(['base', '#5069ad', 'Toronto', 'As declared'].join(' | '))
  })

  test('takes the card to a ramp step picked by its point on the curve', async () => {
    const widget = await opened()
    await widget.findAll('.tm-curve-point')[0]!.trigger('click')
    expect(card(widget)).toContain(palette.NAMES[palette.LADDERS.toronto[0]!])
  })

})

describe('a reader of the palette’s card', () => {
  test('hides the words on their way out from a screen reader while the new ones settle', async () => {
    const widget = await opened(false)
    await pick(widget, 'toronto')
    const named  = widget.findAll('.tm-palette-name > span')
    expect(named.map(words => [words.text(), words.attributes('aria-hidden')]))
      .toStrictEqual([[palette.NAMES[WIDGETS.palette.start], 'true'], ['Toronto', undefined]])
  })

  test.each([
    { copied: palette.EXPRESSIONS[WIDGETS.palette.start], token: WIDGETS.palette.start },
    { copied: palette.PALETTE.toronto,          token: 'toronto'   }
  ] as const)('copies the CSS that derives $token, and says so', async ({ copied, token }) => {
    const widget = await opened()
    await pick(widget, token)
    await flushPromises()
    await widget.get('.tm-palette-copy').trigger('click')
    await flushPromises()
    expect(await navigator.clipboard.readText()).toBe(copied)
    expect(widget.get('.tm-palette-copy').text()).toBe('Copied')
  })
})

describe('the palette’s repaint', () => {
  test('drains a ramp step that keeps less than all its chroma through its whole mix', async () => {
    const widget = await opened()
    await pick(widget, 'toronto-mid')
    await pick(widget, 'toronto-haze')
    const { frames, length, offsets } = repainted(widget)
    expect(frames.slice(1)).toStrictEqual([palette.PALETTE['toronto-mid'], palette.PALETTE['toronto-haze']])
    expect([length, offsets[1]]).toStrictEqual([WIDGETS.palette.drain.length, WIDGETS.palette.drain.at])
  })

  test('glides a ramp step that keeps all its chroma straight to its color', async () => {
    const widget = await opened()
    await pick(widget, 'toronto-pale')
    const { frames, length } = repainted(widget)
    expect([frames.at(-1), frames.length, length])
      .toStrictEqual([palette.PALETTE['toronto-pale'], 2, DURATIONS.settle])
  })

  test('lands a pick at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const widget = await opened()
    await pick(widget, 'toronto-pale')
    expect(widget.get('.tm-palette-swatch').element.getAnimations()).toStrictEqual([])
  })
})

describe('the palette’s bar', () => {
  test('sets the knot and each tick at its ramp step’s place along the bar, in whole pixels', async () => {
    const widget = await opened()
    expect(widget.get('.tm-palette-knot').attributes('style')).toContain(along(WIDGETS.palette.start))
    expect(widget.findAll('.tm-palette-tick:not(.tm-palette-gone)').map(tick => tick.attributes('style')))
      .toStrictEqual(palette.LADDERS.toronto.map(token => expect.stringContaining(along(token))))
  })

  test('rings the tick of the color itself and fades those past the end of a shorter ladder', async () => {
    const widget = await opened()
    await widget.findAll('.tm-picker-color').find(color => color.attributes('aria-label') === 'Celadon')!
      .trigger('click')
    expect(widget.findAll('.tm-palette-tick:not(.tm-palette-gone)')).toHaveLength(palette.LADDERS.celadon.length)
    expect(widget.findAll('.tm-palette-root')).toHaveLength(1)
    expect(widget.get('.tm-palette-rule').attributes('style')).toContain(palette.swatch('celadon'))
  })

  test('holds the knot and the ticks still as the page lays the bar out anew', async () => {
    const resize = resizing()
    const widget = mount(Palette, { attachTo: document.body })
    await resize(WIDE)
    await pick(widget, 'toronto-pale')
    expect(widget.find('.tm-palette-still').exists()).toBe(false)
    await resize(WIDE / 2)
    expect(widget.find('.tm-palette-still').exists()).toBe(true)
  })
})

describe('the palette’s widget over its table', () => {
  test('folds the region’s table shut beneath the widget', async () => {
    const details = (await opened()).get('.tm-palette > details')
    expect([details.attributes('open'), details.get('summary').text(), details.find('table.tabled').exists()])
      .toStrictEqual([undefined, 'Every value as a table', true])
  })

  test('sets no fold where it stands over no table', () => {
    expect(mount(Palette).find('details').exists()).toBe(false)
  })
})

describe('the foot of the palette’s card', () => {
  test('lists where the palette sets the ramp step it opens on', async () => {
    const widget = await opened()
    for (const use of palette.USES[WIDGETS.palette.start]) expect(note(widget)).toContain(use)
  })

  test('lists where the palette sets a declared color once a reader picks it', async () => {
    const widget = await opened()
    await widget.get('.tm-picker-color[aria-label="Toronto"]').trigger('click')
    expect(note(widget)).toBe(['Set in', ...palette.USES.toronto].join(''))
  })

  test('says so where no role, mark, or series takes a color', async () => {
    const widget = await opened()
    await widget.get('.tm-picker-color[aria-label="Eureka"]').trigger('click')
    expect(note(widget)).toContain('No role, mark, or series takes it.')
  })

  test('keeps a note for every color and ramp step in one stack, so the card stands still', async () => {
    expect((await opened()).findAll('.tm-palette-card .tm-stack-layer')).toHaveLength(Object.keys(palette.PALETTE).length)
  })
})
