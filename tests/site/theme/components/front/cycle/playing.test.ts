// @vitest-environment happy-dom
import { describe, expect, vi } from 'vitest'
import { computed }             from 'vue'

import { Cycle }                                         from '../../../../../../docs/.vitepress/lib/shared/front/cycle/cycle.ts'
import { Network }                                       from '../../../../../../docs/.vitepress/lib/shared/front/cycle/network.ts'
import { SETTLING }                                      from '../../../../../../docs/.vitepress/lib/shared/front/cycle/schemas.ts'
import { SCHEDULE }                                      from '../../../../../../docs/.vitepress/lib/shared/schedule/schemas.ts'
import { Playing }                                       from '../../../../../../docs/.vitepress/theme/components/front/cycle/playing.ts'
import { LAYOUT, NAMES }                                 from '../../../../common/front/cycle.ts'
import { PLATE, cycled }                                 from '../../../../common/front/widget.ts'
import { asked, asking, frames, resizing, seeing, test } from '../../../../common/harness/mounting.ts'

const NETWORK = new Network()
const PLACE   = NETWORK.most[0]!
const OTHER   = NETWORK.places.find(place => place !== PLACE)!

/**
 * The ring's two sides a line's path writes.
 */
const SIDES = /Q\S+ \S+ (?<near>\S+) \S+ A\S+ \S+ 0 1 \d (?<far>\S+) /u
/**
 * Where the widget's craft stands along its ruler.
 */
const CRAFT = 'svg[role=img] g[transform^="translate("]:not(.tr-cycle-swath)'

/**
 * The widget laid out and on its way through the next cycle's first pass.
 */
async function running() {
  const lay    = resizing()
  const played = cycled()
  await lay(960)
  await played.run((SETTLING.rings.leave + SETTLING.rings.stagger) / SETTLING.clock.speed + 0.1)
  return { ...played, lay }
}

/**
 * The elements the page makes and the drawings it sets whole on each of the
 * browser's next `count` frames.
 */
function added(run: (seconds: number) => Promise<void>, count: number): Promise<number[]> {
  const spies = [
    vi.spyOn(document, 'createElement'),
    vi.spyOn(document, 'createElementNS'),
    vi.spyOn(Element.prototype, 'innerHTML', 'set')
  ]
  const made   = (): number => spies.reduce((total, spy) => total + spy.mock.calls.length, 0)
  const onward = async (left: number, before: number): Promise<number[]> => {
    if (left === 0) return []
    await run(1 / 60)
    const now = made()
    return [now - before, ...await onward(left - 1, now)]
  }
  return onward(count, made())
}

describe('playing the cycle', () => {
  test('starts from the cycle’s close where it has not run, and holds where it stood once stopped', () => {
    const playing = new Playing(NETWORK)
    playing.start()
    expect(playing.moment)
      .toStrictEqual({ cycle: Cycle.closing(NETWORK), focused: false, pointed: undefined })
    const held = new Cycle(NETWORK, 3)
    playing.cycle.value = held
    playing.stop()
    playing.start()
    expect(playing.moment.cycle).toBe(held)
  })

  test('holds the clock while a place is pointed at, even when the page lets it run again', () => {
    const playing = new Playing(NETWORK)
    playing.point(PLACE)
    playing.start()
    expect([playing.moment, asked()]).toStrictEqual([{ cycle: undefined, focused: false, pointed: PLACE }, 0])
  })

  test('starts the cycle again from its close once the place is let go, only where the page lets it run', () => {
    const still = new Playing(NETWORK)
    still.point(PLACE)
    still.point()
    expect(still.moment).toStrictEqual({ cycle: undefined, focused: false, pointed: undefined })
    const played = new Playing(NETWORK)
    played.start()
    played.cycle.value = new Cycle(NETWORK, 3)
    played.point(PLACE)
    played.point(PLACE)
    played.point()
    expect(played.moment.cycle).toStrictEqual(Cycle.closing(NETWORK))
  })
})

describe('the keyboard’s focus on a place', () => {
  test('holds the place it stands on as pointing does, and marks that the focus holds it', () => {
    const playing = new Playing(NETWORK)
    playing.start()
    const before = asked()
    playing.focus(PLACE)
    frames(1 / 60)
    expect([playing.moment.focused, playing.moment.pointed, asked()]).toStrictEqual([true, PLACE, before])
  })

  test('hands the place to a pointer that reaches it, which holds it as pointing alone does', () => {
    const playing = new Playing(NETWORK)
    playing.focus(PLACE)
    playing.point(PLACE)
    expect([playing.moment.focused, playing.moment.pointed]).toStrictEqual([false, PLACE])
  })

  test('keeps a pointer’s hold on another place once the focus leaves the plate', () => {
    const playing = new Playing(NETWORK)
    playing.focus(PLACE)
    playing.point(OTHER)
    playing.focus()
    expect([playing.moment.focused, playing.moment.pointed]).toStrictEqual([false, OTHER])
  })

  test('leaves the cycle running on once the focus leaves after a pointer has let its place go', () => {
    const playing = new Playing(NETWORK)
    const ran     = new Cycle(NETWORK, 3)
    playing.start()
    playing.focus(PLACE)
    playing.point(OTHER)
    playing.point()
    playing.cycle.value = ran
    playing.focus()
    expect(playing.moment.cycle).toBe(ran)
  })

  test.each([
    { cycle: undefined,              ready: (): void => {},                     where: 'holds it still' },
    { cycle: Cycle.closing(NETWORK), ready: (playing: Playing) => playing.start(), where: 'lets it run'    }
  ])('lets the place go once the focus leaves, starting the cycle again '
   + 'where the page $where', ({ cycle, ready }) => {
    const playing = new Playing(NETWORK)
    ready(playing)
    playing.focus(PLACE)
    playing.focus()
    expect([playing.moment.cycle, playing.moment.focused]).toStrictEqual([cycle, false])
  })
})

describe('the clock as the cycle plays', () => {
  test.each([
    {
      said  : 'a place is pointed at once the cycle runs',
      steps : (playing: Playing) => { playing.point(PLACE) }
    },
    {
      said  : 'a place is pointed at and let go once the page has stopped the cycle',
      steps : (playing: Playing) => {
        playing.stop()
        playing.point(PLACE)
        playing.point()
      }
    }
  ])('asks the browser for no further frame and holds the cycle where it stood once $said', ({ steps }) => {
    const playing = new Playing(NETWORK)
    const held    = new Cycle(NETWORK, 3)
    playing.start()
    playing.cycle.value = held
    const before = asked()
    steps(playing)
    frames(1 / 60)
    expect([playing.moment.cycle, asked()]).toStrictEqual([held, before])
  })
})

describe('what stands still of the plate', () => {
  test('is drawn again when a place is pointed at, and not as the clock runs', () => {
    const playing = new Playing(NETWORK)
    const drawn   = vi.fn<() => ReturnType<Playing['standing']>>(() => playing.standing(LAYOUT, NAMES))
    const held    = computed(drawn)
    expect(held.value.dots).toBeTruthy()
    playing.cycle.value = new Cycle(NETWORK, 5)
    expect(held.value.dots).toBeTruthy()
    expect(drawn).toHaveBeenCalledOnce()
    playing.point(PLACE)
    expect(held.value.dots).toBeTruthy()
    expect(drawn).toHaveBeenCalledTimes(2)
  })
})

describe('the lines the widget runs', () => {
  test('runs a line in the sheet over the plate, its path measured in shares of itself', async () => {
    const { widget } = await running()
    const lines      = widget.findAll('path.tr-cycle-trace')
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.filter(line => line.attributes('pathLength') !== '1')).toStrictEqual([])
  })

  test.each([
    { count: 120, span: 'two seconds of the first pass' },
    { count: 840, span: 'a whole lap' }
  ])('makes no element on most frames over $span', async ({ count }) => {
    const { run } = await running()
    const each    = await added(run, count)
    expect(each.filter(nodes => nodes === 0).length / count).toBeGreaterThan(0.8)
    expect(Math.max(...each)).toBeGreaterThan(0)
    expect(Math.max(...each)).toBeLessThan(40)
  })

  test('runs no line for a reader who prefers reduced motion', async () => {
    await asking('reduce')
    const lay        = resizing()
    const { widget } = cycled()
    await lay(960)
    expect(widget.findAll('path.tr-cycle-trace')).toHaveLength(0)
  })
})

describe('the widget as the page moves it', () => {
  test('measures its rings and its lines again each time the page lays it out', async () => {
    const { lay, widget } = await running()
    widget.get<SVGSVGElement>(PLATE).element.getScreenCTM = () => new DOMMatrix([2, 0, 0, 2, 7, 0])
    await lay(960)
    const stands = NETWORK.places.map(place => 2 * Number(NETWORK.plate.written(place)[0]) + 7)
    const misses = widget.findAll('path.tr-cycle-trace').map(line => {
      const { far, near } = SIDES.exec(line.attributes('d')!)!.groups!
      return Math.min(...stands.map(one => Math.abs(one - (Number(near) + Number(far)) / 2)))
    })
    expect(Number(widget.get('circle[role=button]').attributes('r'))).toBe(SCHEDULE.ring.reach / 2)
    expect(misses.length).toBeGreaterThan(0)
    expect(Math.max(...misses)).toBeLessThan(0.01)
  })

  test('asks for no frame while off the screen', async () => {
    const see        = seeing()
    const { widget } = await running()
    const before     = asked()
    await see(false)
    vi.mocked(requestAnimationFrame).mock.lastCall![0](99_999)
    expect(asked()).toBe(before)
    widget.unmount()
  })

  test('carries the craft along the ruler by its transform', async () => {
    const { run, widget } = await running()
    const moves = (): string | undefined => widget.get(CRAFT).attributes('transform')
    const was   = moves()
    await run(1)
    expect(moves()).not.toBe(was)
    expect(was).not.toBe('translate(0 0)')
  })

  test.each([
    { found: `${PLATE} .tr-cycle-glow[mask$="-sea)"]`, part: 'the light under the mask keeping it to the water' },
    { found: `${PLATE} .tr-cycle-swath > defs mask`, part: 'the masks of the light that stands still' }
  ])('lays $part', async ({ found }) => {
    const { widget } = await running()
    expect(widget.find(found).exists()).toBe(true)
  })
})

describe('the clock', () => {
  test('takes at most its own rate of the browser’s frames', () => {
    const playing = new Playing(NETWORK)
    const advance = vi.spyOn(Cycle.prototype, 'advanced')
    playing.start()
    frames(2)
    expect(advance.mock.calls.length).toBeGreaterThan(0)
    expect(advance.mock.calls.length).toBeLessThanOrEqual(2 * SETTLING.clock.fps)
    playing.stop()
  })
})
