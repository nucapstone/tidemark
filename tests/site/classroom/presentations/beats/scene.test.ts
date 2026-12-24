// @vitest-environment happy-dom
import { describe, expect } from 'vitest'

import { Scene, type Slide } from '../../../../../docs/classroom/presentations/beats/scene.ts'
import { after, holding } from '../../../common/harness/mounting.ts'
import { test } from '../../../common/presentations/stage.ts'

/**
 * How many times each of a scene's ticks has run, by what it reads.
 */
interface Runs {
  clock: number
  motion: number
  seconds: number
}

/**
 * Which of the scene's waiting parts show, by id.
 */
const shown = (scene: Scene): string[] => [...scene.svg.querySelectorAll('.tk-bt.on')].map(part => part.id).toSorted()

/**
 * A slide of three beats holding a part for each way a part waits on a beat,
 * a hook keeping each beat it is called with in `hooked`, and a tick for each
 * thing a tick can read, counting its runs into `runs`.
 */
function slideOf(hooked: [number, boolean][], runs: Runs): Slide {
  return {
    beats: ['one', 'two', 'three'],
    cls: 'tk-test',
    name: 'Test',

    draw(sc) {
      sc.at(1, sc.el('circle', { id: 'at' }), 'draw')
      sc.until(1, sc.el('rect', { id: 'until' }))
      sc.dim(2, sc.el('path', { id: 'dim' }))
      sc.lines(10, 20, ['first', 'second'], 'tk-small', 30)
      sc.on((beat, instant) => {
        hooked.push([beat, instant])
      })
      sc.tick(s => {
        runs.motion += 1
        s.p(1, 0.5)
      })
      sc.tick(s => {
        runs.clock += 1
        s.clock()
      })
      sc.tick(s => {
        runs.seconds += 1
        s.seconds()
      })
    }
  }
}

/**
 * A scene drawn in a fresh host on the page, beside the runs its ticks count
 * and the beats its hook was called with.
 */
function staged(folio: number | null = null): { hooked: [number, boolean][]; runs: Runs; scene: Scene } {
  const runs = { clock: 0, motion: 0, seconds: 0 }
  const hooked = [] as [number, boolean][]
  const host = document.createElement('div')
  document.body.append(host)
  return { hooked, runs, scene: new Scene(host, slideOf(hooked, runs), { folio }) }
}

describe('a scene’s beats', () => {
  test('shows each part from the beat that brings it in, and until the beat it lasts until', () => {
    const { scene } = staged()
    const steps = [0, 1, 2].map(beat => {
      scene.go(beat)
      return shown(scene)
    })
    scene.dispose()
    expect(steps).toStrictEqual([['until'], ['at'], ['at', 'dim']])
  })

  test('holds a beat not yet begun at its start, and brings a beat stepped past in whole', () => {
    const { scene } = staged()
    scene.go(1, true)
    const [ahead, past] = [scene.p(2), scene.p(0)]
    scene.dispose()
    expect([ahead, past]).toStrictEqual([0, 1])
  })

  test.for([
    ['a step back', 0, false],
    ['a step at once to the beat still playing', 1, true]
  ] as const)('brings a beat in whole after %s', ([, beat, instant]) => {
    const { scene } = staged()
    scene.go(0, false, 1000)
    scene.go(1, false, 1000)
    scene.go(beat, instant, 1000)
    const share = scene.p(beat)
    scene.dispose()
    expect(share).toBe(1)
  })
})

describe('a scene’s step', () => {
  test('runs its hooks on each beat it steps to, and whether it skips the parts’ own easing', () => {
    const { hooked, scene } = staged()
    scene.go(9, true)
    scene.go(-3)
    scene.dispose()
    expect(hooked).toStrictEqual([
      [2, true],
      [0, false]
    ])
  })

  test('skips the parts’ own easing for two frames when it steps at once', async () => {
    const { scene } = staged()
    scene.go(1, true)
    const easing = scene.svg.classList.contains('tk-instant')
    await after(40)
    const eased = scene.svg.classList.contains('tk-instant')
    scene.dispose()
    expect([easing, eased]).toStrictEqual([true, false])
  })
})

describe('a scene’s ticks', () => {
  test('runs a tick reading a beat’s motion until the motion ends, and again once the scene steps', async () => {
    const { runs, scene } = staged()
    scene.go(0)
    await after(200)
    const before = runs.motion
    scene.go(1)
    await after(1000)
    const moving = runs.motion
    await after(1000)
    scene.dispose()
    expect([before, moving - before > 20, runs.motion]).toStrictEqual([2, true, moving])
  })

  test('runs a tick reading a clock on every frame for as long as the scene stands', async () => {
    const { runs, scene } = staged()
    await after(1000)
    scene.dispose()
    const ran = runs.clock
    await after(100)
    expect([ran, runs.seconds, runs.clock]).toStrictEqual([63, 63, 63])
  })

  test('holds every motion at its end while the site’s drawings hold', async () => {
    await holding()
    const { scene } = staged()
    scene.go(1)
    const [p, clock] = [scene.p(1, 4), scene.clock()]
    scene.dispose()
    expect([p, clock]).toStrictEqual([1, 0])
  })
})

describe('a scene’s drawing', () => {
  test.each([
    { folio: 3, numbered: ['03'] },
    { folio: null, numbered: [] }
  ])('numbers its slide at the top right as $numbered', ({ folio, numbered }) => {
    const { scene } = staged(folio)
    const number = [...scene.svg.querySelectorAll('.tk-halo')].map(halo => halo.textContent)
    scene.dispose()
    expect(number).toStrictEqual(numbered)
  })

  test('sets several lines from one baseline, each a span the step apart, and takes itself off the page', () => {
    const { scene } = staged()
    const spans = [...scene.svg.querySelectorAll('tspan')].map(span => [span.textContent, span.getAttribute('dy')])
    const host = scene.svg.parentElement!
    scene.dispose()
    expect([spans, host.children.length]).toStrictEqual([
      [
        ['first', '0'],
        ['second', '30']
      ],
      0
    ])
  })

  test('makes its definitions once and gives every id once', () => {
    const { scene } = staged()
    const [one, two] = [scene.defs, scene.defs]
    const [a, b] = [scene.id('a'), scene.id('a')]
    scene.dispose()
    expect([one === two, a === b]).toStrictEqual([true, false])
  })
})
