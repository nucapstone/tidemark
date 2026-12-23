// @vitest-environment happy-dom
import { describe, expect, onTestFinished } from 'vitest'

import { RECORDING } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick-said.ts'
import { YARDSTICK } from '../../../../../../docs/classroom/presentations/2.0/slides/yardstick.ts'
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
