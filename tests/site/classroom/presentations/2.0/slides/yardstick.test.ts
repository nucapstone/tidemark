// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import recording from '../../../../../../docs/.vitepress/lib/shared/talk/recording/recording.json' with { type: 'json' }
import { ANCHORS, DOTS } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick-data.ts'
import { LEAVES } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick-dots.ts'
import { RECORDING, SAID, slideAt } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick-said.ts'
import { YARDSTICK } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick.ts'
import { SLIDES } from '../../../../../../docs/classroom/presentations/2.0/talk/slides.ts'
import { Scene } from '../../../../../../docs/classroom/presentations/beats/scene.ts'
import { staged, staging, test } from '../../../../common/presentations/stage.ts'

/**
 * The second each beat ends on.
 */
const ENDS = [...RECORDING.starts.slice(1), RECORDING.total]

/**
 * The seconds `beat` has run for once the recording's clock reads `at`.
 */
const elapsed = (at: number, beat: number): number => Math.max(0, at - RECORDING.starts[beat]!)

/**
 * `part` and everything inside it that is not faded out, as tags, attributes,
 * and words.
 */
function read(part: Element): string {
  if (part.getAttribute('opacity') !== null && Number(part.getAttribute('opacity')) === 0) return ''
  const attributes = [...part.attributes].map(({ name, value }) => `${name}=${value}`).join(' ')
  const words = part.children.length > 0 ? [...part.children].map(read).join('') : (part.textContent ?? '')
  return `<${part.tagName} ${attributes}>${words}`
}

/**
 * What `scene` shows: every part not faded out with its attributes and words,
 * each generated id taken as its name.
 */
function shown(scene: Scene): string[] {
  return read(scene.svg)
    .replaceAll(/(tk[a-z]+)\d+/gu, '$1')
    .replaceAll(' tk-instant', '')
    .split('<')
}

/**
 * The slide played beat by beat through `beat`, as a press steps the talk, each
 * beat drawn along its whole length.
 */
function played(beat: number): Scene {
  const scene = staged(YARDSTICK)
  let opened = performance.now()
  for (let b = 0; b <= beat; b++) {
    const length = (ENDS[b]! - RECORDING.starts[b]!) * 1000
    scene.go(b, false, opened)
    for (let step = 1; step <= 40; step++) scene.frame(opened + (length * step) / 40)
    opened += length
  }
  return scene
}

/**
 * The slide on the recording's clock, drawn at each of `seconds` in turn.
 */
function seeked(...seconds: readonly number[]): Scene {
  const host = document.createElement('div')
  document.body.append(host)
  const scene = new Scene(host, YARDSTICK, { elapsed })
  onTestFinished(() => {
    scene.dispose()
  })
  for (const at of seconds) {
    const beat = RECORDING.starts.findLastIndex(start => at >= start)
    scene.go(beat, true, at * 1000)
  }
  return scene
}

const words = (scene: Scene, selector: string): (string | null)[] =>
  [...scene.svg.querySelectorAll(selector)].map(part => part.textContent)

describe('slide 8 of the 2.0 talk', () => {
  test.for([0, 1, 2, 3])('lands on the same picture at beat index %i however it is reached', beat => {
    staging()
    const through = shown(played(beat))
    const jumped = staged(YARDSTICK)
    jumped.go(beat, true)
    const back = played(Math.min(beat + 1, 3))
    back.go(beat, true, performance.now() + 1e6)
    expect([shown(jumped), shown(back)]).toStrictEqual([through, through])
  })

  test.for([4.2, 6.5, 7.6, 16, 24])('draws second %f the same after a seek back to it', at => {
    staging()
    expect(shown(seeked(RECORDING.total, at))).toStrictEqual(shown(seeked(at)))
  })

  test.for([
    { beat: 2, figure: '+3.0 cm', medians: ['+3.4', '+6.0', '+3.0', '+2.0', '+1.4'] },
    { beat: 3, figure: '0.0 cm', medians: ['+0.4', '+3.0', '0.0', '−1.0', '−1.6'] }
  ])('holds beat index $beat on its settled figures', ({ beat, figure, medians }) => {
    staging()
    const scene = staged(YARDSTICK)
    scene.go(beat, true)
    expect([words(scene, '.tk-ys-med'), words(scene, '.tk-fig-m')]).toStrictEqual([medians, [figure]])
  })
})

describe('slide 8 against the recording', () => {
  test('opens each beat, and ends its voice, on the seconds the recording does', () => {
    const slide = SLIDES.findIndex(one => one.slide === YARDSTICK)
    const [voice, end] = recording.voices[slide]!
    const spoken = [...recording.slides[slide]!.slice(1), end!].map(second => (second - voice!).toFixed(2))
    const ends = [...RECORDING.starts.slice(1), RECORDING.total - SLIDES[slide]!.rest!]

    expect(ends.map(second => second.toFixed(2))).toStrictEqual(spoken)
  })

  test.for([
    { beat: 2, frame: 36_010, moved: 36.01, now: 36.01, where: 'a recording playing into it' },
    { beat: 2, frame: 5_000_000, moved: SAID.those, now: 36.01, where: 'a beat on its own clock' },
    { beat: 2, frame: 36_040, moved: SAID.those, now: 36.04, where: 'the third beat held at its end' },
    { beat: 3, frame: 36_040, moved: 36.04, now: 36.04, where: 'the recording opening the fourth beat' },
    { beat: 3, frame: 5_000_000, moved: SAID.those, now: 36.04, where: 'the fourth beat opening on its own clock' },
    { beat: 3, frame: 36_050, moved: 36.05, now: 36.05, where: 'the fourth beat' }
  ])('has slid the reading as far as second $moved for $where', ({ beat, frame, moved, now }) => {
    expect(slideAt(beat, frame, now)).toBe(moved)
  })

  test.for([
    { at: 27.1, drawn: false },
    { at: 27.2, drawn: true }
  ])('has the first spread bar showing $drawn at second $at', ({ at, drawn }) => {
    staging()
    const bar = seeked(at).svg.querySelector('rect.tk-ys-fill + .tk-ys-halo')!.previousElementSibling!

    expect(Number(bar.getAttribute('opacity')) > 0).toBe(drawn)
  })
})

describe('slide 8 drawn at the recording’s seconds', () => {
  test('stands the ripples open and the satellite on an arc about the corner before their words', () => {
    staging()
    const { svg } = seeked(SAID.misplaced - 0.3)
    const craft = svg.querySelector('.tk-ys-wing')!.parentElement!.parentElement!
    const rings = [...svg.querySelectorAll('ellipse.tk-ys-water')]

    expect([craft.getAttribute('transform'), rings.map(ring => ring.getAttribute('opacity'))]).toStrictEqual([
      'translate(-300.0 -70.0) rotate(-14.0)',
      ['0.9', '0.9', '0.9', '0.9', '0.9']
    ])
  })

  test('sends the first anchor’s passes out in the order its seeded draw gives', () => {
    const own = [...DOTS.keys()].filter(k => DOTS[k]!.anchor === ANCHORS[0])
    const first = own.toSorted((a, b) => LEAVES[a]! - LEAVES[b]!).slice(0, 6)

    expect(first.map(k => own.indexOf(k))).toStrictEqual([0, 6, 109, 13, 104, 58])
  })

  test.for([
    { at: 0.15, drawn: [false, false] },
    { at: 0.25, drawn: [true, false] },
    { at: 0.35, drawn: [true, true] }
  ])('has its base line and its zero showing $drawn at second $at', ({ at, drawn }) => {
    staging()
    const lines = [...seeked(at).svg.querySelectorAll('path.tk-ys-ink[pathLength="1"]')].slice(0, 2)

    expect(lines.map(line => Number(line.getAttribute('opacity')) > 0)).toStrictEqual(drawn)
  })

  test.for([
    { at: 0, drawn: 'none' },
    { at: SAID.anchors, drawn: 'inline' }
  ])('takes the coast’s display as $drawn at second $at, under no mask', ({ at, drawn }) => {
    staging()
    const coast = seeked(at).svg.querySelector('.tk-ys-coast')!

    expect([coast.getAttribute('display'), coast.getAttribute('mask')]).toStrictEqual([drawn, null])
  })

  test('draws the first coast name’s fade-in at two decimals of opacity', () => {
    staging()
    const name = seeked(SAID.anchors + 0.23).svg.querySelector('.tk-ys-place')!

    expect(name.getAttribute('opacity')).toBe('0.25')
  })
})
