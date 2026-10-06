// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { reaching, touching } from '../../theme/reaching.ts'
import { clicked }            from '../common/mounting.ts'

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
