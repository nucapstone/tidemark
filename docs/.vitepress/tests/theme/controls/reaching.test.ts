// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { ref }                  from 'vue'

import { PAUSES }                    from '../../../lib/shared/drawing/timing.ts'
import { Reach, reaching, touching } from '../../../theme/controls/reaching.ts'
import { after, clicked, test }      from '../../common/harness/mounting.ts'

/**
 * The handler `name` among what a mark takes from `reach` for `value`.
 */
const handler = (reach: Reach<string>, value: string, name: string): (() => void) => reach.marks(value)[name] as () => void

describe('the mark a reader reached', () => {
  it('finds the marked element around wherever the pointer landed', () => {
    document.body.innerHTML = '<svg><g data-step="source"><rect/></g></svg>'
    expect(reaching(document.querySelector('rect'), 'step')?.dataset.step).toBe('source')
  })

  it.each([
    { from: null,     said: 'nothing' },
    { from: window,   said: 'the window' },
    { from: document, said: 'the document' }
  ])('reaches nothing from $said, which is no element', ({ from }) => {
    expect(reaching(from, 'step')).toBeNull()
  })

  it('reaches nothing from an element no mark stands around', () => {
    document.body.innerHTML = '<p>words</p>'
    expect(reaching(document.querySelector('p'), 'step')).toBeNull()
  })
})

describe('the pointer a reader reached with', () => {
  it.each([
    { finger: true,  kind: 'touch',   said: 'a finger' },
    { finger: false, kind: 'mouse',   said: 'a mouse' },
    { finger: false, kind: 'pen',     said: 'a pen' },
    { finger: true,  kind: undefined, said: 'a tap Safari before 18.2 sends with no pointer type' }
  ])('takes $said for a finger: $finger', ({ finger, kind }) => {
    expect(touching(clicked({}, kind))).toBe(finger)
  })
})

describe('what a reader picks and reaches', () => {
  test('shows what is picked until a reader reaches something else', () => {
    const reach = new Reach(ref('catalog'))
    handler(reach, 'series', 'onPointerenter')()
    expect(reach.shown.value).toBe('series')
  })

  test('lets what a pointer reached go a beat after it leaves, and no sooner', async () => {
    const reach = new Reach(ref('catalog'))
    handler(reach, 'series', 'onFocus')()
    handler(reach, 'series', 'onBlur')()
    await after(PAUSES.reach - 1)
    expect(reach.shown.value).toBe('series')
    await after(1)
    expect(reach.shown.value).toBe('catalog')
  })

  test('keeps a mark a pointer crosses onto before the beat is out', async () => {
    const reach = new Reach(ref('catalog'))
    handler(reach, 'series', 'onPointerenter')()
    handler(reach, 'series', 'onPointerleave')()
    handler(reach, 'samples', 'onPointerenter')()
    await after(PAUSES.reach)
    expect(reach.shown.value).toBe('samples')
  })

  test('picks what a press lands on, marking it pressed as a button', () => {
    const reach = new Reach(ref('catalog'))
    handler(reach, 'samples', 'onClick')()
    expect([reach.picked.value, reach.marks('samples')['aria-pressed'], reach.marks('catalog')['aria-pressed'], reach.marks('catalog').type])
      .toStrictEqual(['samples', 'true', 'false', 'button'])
  })
})
