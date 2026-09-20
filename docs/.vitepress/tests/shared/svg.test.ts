import { describe, expect, it } from 'vitest'

import { el, escape, fmt, range, ticks, trail, words } from '../../lib/shared/svg.ts'

describe('fmt', () => {
  it.each([
    { expected: '1.2',  value: 1.23456 },
    { expected: '1',    value: 1       },
    { expected: '0',    value: -0.04   },
    // A half rounds toward positive infinity, which is what keeps a build byte stable.
    { expected: '-1.2', value: -1.25   },
    { expected: 'keep', value: 'keep'  }
  ])('renders $value as $expected', ({ expected, value }) => {
    expect(fmt(value)).toBe(expected)
  })
})

describe('escape', () => {
  it('turns every character that would end an attribute into its entity', () => {
    expect(escape('a"b&c<d>e')).toBe('a&quot;b&amp;c&lt;d&gt;e')
  })
})

describe('el', () => {
  it('closes an element on itself where it carries no children', () => {
    expect(el('path', { d: 'M0 0' })).toBe('<path d="M0 0"/>')
  })

  it('rounds a numeric attribute and wraps any children it is given', () => {
    expect(el('g', { x: 1.239 }, ['<path/>'])).toBe('<g x="1.2"><path/></g>')
  })

  it('escapes a value that would otherwise end the attribute early', () => {
    expect(el('circle', { 'aria-label': 'a "quoted" <name>' }))
      .toBe('<circle aria-label="a &quot;quoted&quot; &lt;name&gt;"/>')
  })
})

describe('words', () => {
  it('escapes its content, so a drawing built from prose stays well formed', () => {
    expect(words('a & b', { x: 0 })).toBe('<text x="0">a &amp; b</text>')
  })
})

describe('range', () => {
  it.each([
    { expected: [0, 5, 10], from: 0, step: 5, to: 10 },
    { expected: [0],        from: 0, step: 1, to: 0  },
    { expected: [],         from: 5, step: 1, to: 0  }
  ])('walks $from to $to by $step', ({ expected, from, step, to }) => {
    expect(range(from, to, step)).toStrictEqual(expected)
  })

  it('reaches its end where the step divides the span, whatever the floating point', () => {
    expect(range(0, 1, 0.1)).toHaveLength(11)
  })
})

describe('trail', () => {
  it('opens on a move and continues on lines', () => {
    expect(trail([[0, 1], [2.25, 3]])).toBe('M0 1 L2.3 3')
  })
})

describe('ticks', () => {
  it('draws one subpath per value, across or along', () => {
    expect(ticks([10, 20], 5, 4)).toBe('M10 5 v4 M20 5 v4')
    expect(ticks([10], 5, 4, false)).toBe('M5 10 h4')
  })
})
