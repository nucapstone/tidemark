// @vitest-environment happy-dom
import { type VueWrapper, mount } from '@vue/test-utils'
import { describe, expect, vi }   from 'vitest'
import { nextTick }               from 'vue'

import { Cycle }                                                          from '../../../../../lib/shared/front/cycle/cycle.ts'
import { CYCLE_SAID, Network }                                            from '../../../../../lib/shared/front/cycle/network.ts'
import { SETTLING }                                                       from '../../../../../lib/shared/front/cycle/schemas.ts'
import * as schedule                                                      from '../../../../../lib/shared/schedule/schedule.ts'
import { SCHEDULE }                                                       from '../../../../../lib/shared/schedule/schemas.ts'
import { NetworkCycle }                                                   from '../../../../../theme/components/front/cycle/cycle.tsx'
import { asking, clicked, focusing, holding, overfineOn, resizing, test } from '../../../../common/harness/mounting.ts'

const NETWORK = new Network()
const BAR     = schedule.placeOf('NWLON_8413320')
/**
 * Where each part the suite reads stands in the widget's markup, meaning the
 * card's band, its first paragraph, the pass's numeral beside its label, the
 * plate's drawing, the readout holding the title over the line told under it,
 * the ruler's drawing, and the title itself.
 */
const AT = {
  band    : 'p > span:first-child',
  numeral : 'p + div > div:first-child > span + span',
  plate   : 'svg[role=group]',
  readout : 'div:nth-child(2) > div:first-child div',
  ruler   : 'svg[role=img]',
  title   : 'div:nth-child(2) > div:first-child div > span:first-child'
} as const

/**
 * The widget on the page, its plate laid out one pixel to a unit of the plate
 * from the window's corner, since happy-dom lays out nothing, beside what runs
 * the browser's clock on for `seconds` at sixty frames a second, carrying on
 * from wherever the last run left it.
 */
function cycled(): { run: (seconds: number) => Promise<void>, widget: VueWrapper } {
  const widget = mount(NetworkCycle, { attachTo: document.body })
  let now      = 0
  widget.get<SVGSVGElement>(AT.plate).element.getScreenCTM = () => new DOMMatrix()
  return {
    run: async seconds => {
      for (let at = 0; at < seconds * 60; at += 1) {
        now += 1000 / 60
        vi.mocked(requestAnimationFrame).mock.lastCall![0](now)
      }
      await nextTick()
    },
    widget
  }
}

/**
 * A pointer of `kind` acting on the plate at `at`, in the plate's own units.
 */
async function pointing(
  widget             : VueWrapper,
  kind               : string,
  [clientX, clientY] : readonly [number, number],
  pointerType        = 'mouse'
) {
  const event = new PointerEvent(kind, { bubbles: true, clientX, clientY, pointerType })
  widget.get(AT.plate).element.dispatchEvent(event)
  await nextTick()
}

const band = (widget: VueWrapper): string => widget.get(AT.band).text()

describe('the widget as the page draws it', () => {
  test('lays the ground first on the plate, beneath its light, under the mark that paints it', () => {
    const plate     = mount(NetworkCycle).get(AT.plate)
    const [, first] = plate.element.children
    expect([plate.classes('tr-terrain'), first!.firstElementChild!.getAttribute('class')])
      .toStrictEqual([true, 'tr-terrain-sea'])
  })

  test('rests on every ring settled, the card counting the whole cycle', () => {
    const widget = mount(NetworkCycle)
    expect([band(widget), widget.findAll('.tr-pass-ring').length > NETWORK.ringed.length])
      .toStrictEqual(['One cycle of 21 days', true])
  })

  test.each<{ drawing: keyof typeof AT, named: string, role: string }>([
    { drawing: 'plate', named: CYCLE_SAID, role: 'group' },
    {
      drawing : 'ruler',
      named   : `The ${NETWORK.days}-day cycle, each pass on the day it flies, `
              + 'north above the line and south below',
      role    : 'img'
    }
  ])('reads $drawing to a screen reader as a $role named for what it shows', ({ drawing, named, role }) => {
    const shown = mount(NetworkCycle).get(AT[drawing])
    expect([shown.attributes('role'), shown.attributes('aria-label')]).toStrictEqual([role, named])
  })

  test('sets the key in the plate’s corner, a row for each mark in the hue its name takes', () => {
    const rows = mount(NetworkCycle).findAll('[role=listitem]')
    expect(rows.map(row => (row.element as HTMLElement).style.getPropertyValue('--tm-mark-ink')))
      .toStrictEqual(['celadon', 'celadon', 'apricot', 'muted', 'apricot'].map(hue => `var(--tm-${hue}-shown)`))
    expect(rows.map(row => row.attributes('tabindex'))).toStrictEqual(rows.map(() => '0'))
  })

  test('draws the card’s strip, glyph, and ticks, and the ruler’s pins beneath', () => {
    const widget = mount(NetworkCycle)
    expect([
      widget.findAll('.tr-cycle-cell').length,
      widget.findAll('svg[viewBox="0 0 26 26"] .tr-pass-ring').length,
      widget.findAll('.tr-cycle-tick').length,
      widget.findAll(`${AT.ruler} [data-pass]`).length
    ]).toStrictEqual([
      NETWORK.widest.covers.length, NETWORK.most[0]!.numbers.length, NETWORK.ringed.length, NETWORK.flights.length
    ])
  })
})

describe('the cycle playing', () => {
  test('carries the settled rings off as the cycle closes, then plays the next cycle from its first pass', async () => {
    const { run, widget } = cycled()
    await run(0.2)
    expect(band(widget)).toBe('The cycle closes')
    await run((SETTLING.rings.leave + SETTLING.rings.stagger) / SETTLING.clock.speed)
    expect(widget.get(AT.numeral).text()).toBe(String(NETWORK.flights[0]!.number))
    expect([widget.find('.tr-cycle-arrow'), widget.find(`${AT.ruler} .tr-cycle-craft`)]
      .map(found => found.exists())).toStrictEqual([true, true])
  })

  test('unrolls the first pass’s light over the water as the next cycle opens', async () => {
    const { run, widget } = cycled()
    await run(0.2)
    await run((SETTLING.rings.leave + SETTLING.rings.stagger) / SETTLING.clock.speed + 0.1)
    expect(widget.findAll(`${AT.plate} .tr-cycle-glow [data-pass]`).length).toBeGreaterThan(0)
  })

  test('holds the settled frame for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const { widget } = cycled()
    await nextTick()
    expect([band(widget), vi.mocked(requestAnimationFrame).mock.calls]).toStrictEqual(['One cycle of 21 days', []])
  })
})

describe('pointing at a place', () => {
  test('holds the cycle on what the card says of the place a mouse stands over, and lets it go on leaving', async () => {
    const { run, widget } = cycled()
    await run(0.2)
    await pointing(widget, 'pointermove', NETWORK.plate.at(BAR))
    expect([band(widget), widget.get(AT.title).text(), widget.get('[aria-live]').text()])
      .toStrictEqual(['Pointed at', BAR.title, schedule.sitting(BAR)])
    await run(1)
    expect(band(widget)).toBe('Pointed at')
    await pointing(widget, 'pointerleave', [0, 0])
    expect(widget.get(AT.numeral).text()).toBe(String(Cycle.closing(NETWORK).flying.number))
    await run(0.2)
    expect(band(widget)).toBe('The cycle closes')
  })

  test('trades the title for a new block as a place is pointed at, so the two can fade', async () => {
    const { widget } = cycled()
    const resting    = widget.get(AT.readout).element
    await pointing(widget, 'pointermove', NETWORK.plate.at(BAR))
    expect([widget.get(AT.readout).element === resting, widget.get(AT.title).text()])
      .toStrictEqual([false, BAR.title])
  })

  test('points at the place a finger taps, lets it go on a tap over open water, and ignores a finger’s move', async () => {
    const { widget } = cycled()
    const [x, y]     = NETWORK.plate.at(BAR)
    await pointing(widget, 'pointermove', [x, y], 'touch')
    expect(band(widget)).not.toBe('Pointed at')
    await pointing(widget, 'click', [x + (SCHEDULE.ring.reach + SCHEDULE.ring.touch) / 2, y], 'touch')
    expect(widget.get(AT.title).text()).toBe(BAR.title)
    await pointing(widget, 'click', [x + 4, y], 'mouse')
    await pointing(widget, 'pointerleave', [0, 0], 'touch')
    expect(widget.get(AT.title).text()).toBe(BAR.title)
    await pointing(widget, 'click', [5, 395], 'touch')
    expect(widget.get(AT.title).text()).toBe('Every gauge on the coast')
  })

  test('takes a click carrying no pointer type as a tap, as Safari before 18.2 sends one', async () => {
    const { widget }         = cycled()
    const [clientX, clientY] = NETWORK.plate.at(BAR)
    widget.get(AT.plate).element.dispatchEvent(clicked({ bubbles: true, clientX, clientY }))
    await nextTick()
    expect(widget.get(AT.title).text()).toBe(BAR.title)
  })
})

/**
 * The mark the keyboard's focus stops at over the place `station` names.
 */
const stop = (station: string): string => `circle[role=button][data-station="${station}"]`

describe('the keyboard’s focus on the plate', () => {
  test('stops at every place from west to east, each named for a screen reader as a '
     + 'pointer would find it', () => {
    const stops = mount(NetworkCycle).findAll('circle[role=button]')
    expect(stops.map(one => ['data-station', 'aria-label', 'tabindex'].map(name => one.attributes(name))))
      .toStrictEqual(NETWORK.eastward.map(place => [place.station, place.name, '0']))
  })

  test('holds the cycle on the place it stands at, seated, and lets it go once '
     + 'it leaves the plate', async () => {
    const { run, widget } = cycled()
    await run(0.2)
    await focusing(stop(BAR.station))
    expect([band(widget), widget.get(AT.title).text(),
      widget.get('.tr-cycle-held [data-station]').attributes('data-station')])
      .toStrictEqual(['Pointed at', BAR.title, BAR.station])
    await focusing()
    await run(0.2)
    expect([band(widget), widget.find('.tr-cycle-held').exists()]).toStrictEqual(['The cycle closes', false])
  })

  test('moves the hold from place to place as it steps through them, never letting '
     + 'the cycle run between', async () => {
    const { widget } = cycled()
    const [one, two] = NETWORK.eastward
    await focusing(stop(one!.station))
    await focusing(stop(two!.station))
    expect([band(widget), widget.get('.tr-cycle-held [data-station]').attributes('data-station')])
      .toStrictEqual(['Pointed at', two!.station])
  })

  test('holds nothing where the browser shows no focus, as after a click', async () => {
    const { widget } = cycled()
    vi.spyOn(document.querySelector(stop(BAR.station))!, 'matches').mockReturnValue(false)
    await focusing(stop(BAR.station))
    expect([band(widget) === 'Pointed at', widget.find('.tr-cycle-held').exists()])
      .toStrictEqual([false, false])
  })
})

describe('the site’s pause and the keyboard’s focus', () => {
  test('keeps the site’s pause as what holds the cycle still once the focus has '
     + 'let a place go', async () => {
    const { run, widget } = cycled()
    await run(0.2)
    await holding()
    await focusing(stop(BAR.station))
    await focusing()
    const held = widget.get(AT.band).text()
    await run(1)
    expect(widget.get(AT.band).text()).toBe(held)
  })
})

describe('laying the widget out', () => {
  test('keeps the focus and the hold on a place as the widget lays itself out again', async () => {
    const lay        = resizing()
    const { widget } = cycled()
    await focusing(stop(BAR.station))
    await lay(640)
    expect([(document.activeElement as HTMLElement | null)?.dataset.station,
      widget.get(AT.title).text()]).toStrictEqual([BAR.station, BAR.title])
  })

  test.each([
    { across: 800, drawn: 800 },
    { across: 120, drawn: SETTLING.ruler.least }
  ])('draws the ruler $drawn wide where its holder takes $across', async ({ across, drawn }) => {
    const lay        = resizing()
    const { widget } = cycled()
    const ruler      = widget.get(AT.ruler).element
    ruler.getBoundingClientRect = () => DOMRect.fromRect({ height: SETTLING.ruler.height, width: across })
    await lay(across)
    expect(widget.get(AT.ruler).attributes('viewBox'))
      .toBe(`0 0 ${drawn} ${SETTLING.ruler.height + SETTLING.ruler.playhead.craft.lane}`)
  })
})

describe('the layout the cycle takes from its own width', () => {
  test('stacks the plate over the ruler over the card wherever its box stands narrower than 784 pixels, on the glass as on the front page', () => {
    const widget        = mount(NetworkCycle)
    const [plate, side] = widget.element.children
    expect([widget.classes('@container'), plate!.classList.contains('@max-784:col-span-full'), side!.classList.contains('@max-784:col-span-full')])
      .toStrictEqual([true, true, true])
  })

  test('writes no coordinate past the places a drawing rounds to', () => {
    expect(overfineOn(cycled().widget)).toStrictEqual([])
  })
})
