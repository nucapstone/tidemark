// @vitest-environment happy-dom
import { DURATIONS }                               from '@tidemark/kit/drawing'
import { type DOMWrapper, type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }                    from 'vitest'
import { h, nextTick, ref }                        from 'vue'

import * as palette                                   from '../../../../../lib/shared/identity/palette.ts'
import { WIDGETS }                                    from '../../../../../lib/shared/identity/schemas.ts'
import { ContrastCurve }                              from '../../../../../theme/components/identity/palette/curve.tsx'
import { asking, frames, overfineOn, resizing, test } from '../../../../common/harness/mounting.ts'

/**
 * The curve of `color`'s ramp steps with `step` picked, on a page that lays it
 * out `width` wide, since happy-dom lays out nothing, once it has drawn itself
 * at that width, beside the ramp steps it writes back.
 */
async function curved(color: palette.DeclaredName, step: palette.PaletteName = color, width = 600) {
  const resize = resizing()
  const shown  = ref(color)
  const picked = ref<string[]>([])
  const curve  = mount({
    render: () => h(ContrastCurve, {
      'color'         : shown.value,
      'onUpdate:step' : (token: string) => { picked.value = [...picked.value, token] },
      'step'          : step
    })
  }, { attachTo: document.body })
  await resize(width)
  return { curve, picked, shown }
}

/**
 * Every circle the curve draws, light line first, as `x,y,r`.
 */
const circles = (curve: VueWrapper): string[] => curve.findAll('[data-point]')
  .map(point => ['cx', 'cy', 'r'].map(name => point.attributes(name)).join(','))

/**
 * The points the curve draws with a circle, leaving out every slot past the
 * end of the color's ladder.
 */
const drawn = (curve: VueWrapper): DOMWrapper<Element>[] =>
  curve.findAll('[data-point]').filter(point => Number(point.attributes('r')) > 0)

/**
 * Where each point stands, light line first, as `x,y`.
 */
const placesOf = (curve: VueWrapper): string[] =>
  circles(curve).map(circle => circle.split(',').slice(0, 2).join(','))

describe('the contrast curve', () => {
  test.each(Object.keys(palette.LADDERS) as palette.DeclaredName[])(
    'draws a point on each scheme’s line for every ramp step of %s',
    async color => {
      const { curve } = await curved(color)
      expect(drawn(curve)).toHaveLength(palette.LADDERS[color].length * palette.SCHEMES.length)
    }
  )

  test('draws in the page’s own pixels, every point on a whole one and every guide on a half', async () => {
    const { curve } = await curved('toronto')
    const places    = placesOf(curve).flatMap(place => place.split(',').map(Number))
    expect(curve.get('svg').attributes('viewBox')).toBe(`0 0 600 ${WIDGETS.palette.curve.height}`)
    expect(places.filter(at => !Number.isInteger(at))).toStrictEqual([])
    expect(curve.findAll('[data-guide]').map(guide => Number(guide.attributes('y1')) % 1))
      .toStrictEqual([0.5, 0.5])
  })

  test('rules the ratio WCAG asks of a mark and of text, naming each', async () => {
    const { curve } = await curved('toronto')
    const said      = curve.findAll('[data-said]').map(label => label.text())
    expect(said).toStrictEqual(expect.arrayContaining(['3:1 mark', '4.5:1 text']))
  })

  test('rings the ramp step picked on both lines', async () => {
    const { curve } = await curved('toronto', 'toronto-haze')
    const slot      = palette.LADDERS.toronto.indexOf('toronto-haze')
    const places    = placesOf(curve)
    const rings     = curve.findAll('[data-halo]')
      .map(ring => `${ring.attributes('cx')},${ring.attributes('cy')}`)
    expect(rings).toStrictEqual([places[slot], places[places.length / 2 + slot]])
  })

  test('draws nothing before the page gives it a width', async () => {
    const { curve } = await curved('toronto', 'toronto', 0)
    expect(curve.get('svg').element.childElementCount).toBe(0)
  })
})

describe('a reader on the contrast curve', () => {
  test('writes back the ramp step a reader picks by its point', async () => {
    const { curve, picked } = await curved('toronto')
    await curve.findAll('[data-point]')[0]!.trigger('click')
    expect(picked.value).toStrictEqual([palette.LADDERS.toronto[0]])
  })

  test('lights a ramp step’s point on both lines while the pointer rests on either', async () => {
    const { curve } = await curved('toronto')
    const named     = palette.NAMES[palette.LADDERS.toronto[1]!]
    const hot       = () => curve.findAll('[data-hot]').map(point => point.find('title').text())
    await curve.findAll('[data-point]')[1]!.trigger('pointerenter')
    expect(hot())
      .toStrictEqual(palette.SCHEMES.map(scheme => expect.stringMatching(`^${named} on the ${scheme} page`)))
    await curve.findAll('[data-point]')[1]!.trigger('pointerleave')
    expect(hot()).toStrictEqual([])
  })

  test.each([
    { reaches: 'enough for words',  scheme: 'light', token: 'toronto-night' },
    { reaches: 'enough for a mark', scheme: 'dark',  token: 'toronto'       },
    { reaches: 'short of a mark',   scheme: 'light', token: 'toronto-pale'  }
  ] as const)('says $token reads $reaches on the $scheme page', async ({ reaches, scheme, token }) => {
    const { curve } = await curved('toronto')
    const said      = curve.findAll('[data-point] title').map(title => title.text())
    expect(said.filter(line => line.startsWith(`${palette.NAMES[token]} on the ${scheme} page, `)))
      .toStrictEqual([expect.stringMatching(new RegExp(`, ${reaches}$`, 'u'))])
  })
})

describe('the contrast curve between two colors', () => {
  test('slides from one color’s places toward the next for a reader who welcomes motion', async () => {
    const { curve, shown } = await curved('toronto')
    const before           = circles(curve)
    shown.value            = 'celadon'
    await nextTick()
    expect(circles(curve)).toStrictEqual(before)
  })

  test('lands on the next color’s places at once for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const { curve, shown } = await curved('toronto')
    const before           = circles(curve)
    shown.value            = 'celadon'
    await nextTick()
    expect(circles(curve)).not.toStrictEqual(before)
    expect(drawn(curve)).toHaveLength(palette.LADDERS.celadon.length * palette.SCHEMES.length)
  })

  test.each([
    { roomy: true,  width: 600 },
    { roomy: false, width: 240 }
  ])('names each line past its last point only where the plot leaves room there, at $width wide', async ({
    roomy,
    width
  }) => {
    const { curve } = await curved('toronto', 'toronto', width)
    const places    = placesOf(curve)
    const last      = Number(places[places.length / 2 - 1]!.split(',')[0])
    const moved     = curve.get('[data-key]').attributes('transform')!
    const keyed     = /translate\((?<x>\S+)/u.exec(moved)!.groups!
    expect(Number(keyed.x) > last).toBe(roomy)
  })

  test('writes no coordinate past the places a drawing rounds to', async () => {
    expect(overfineOn((await curved('toronto')).curve)).toStrictEqual([])
  })

  test('writes no radius past those places while sliding on to the next color', async () => {
    const { curve, shown } = await curved('toronto')
    shown.value            = 'celadon'
    await nextTick()
    vi.advanceTimersByTime(DURATIONS.settle / 2)
    frames(1 / 60)
    await nextTick()
    expect(overfineOn(curve)).toStrictEqual([])
  })
})
