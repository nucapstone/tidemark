// @vitest-environment happy-dom
import * as svg                 from '@tidemark/kit/drawing'
import { describe, expect, it } from 'vitest'

describe('fmt', () => {
  it.each([
    { expected: '1.2',  value: 1.23456 },
    { expected: '1',    value: 1       },
    { expected: '0',    value: -0.04   },
    // A half rounds toward positive infinity, which is what keeps a build byte stable.
    { expected: '-1.2', value: -1.25   },
    { expected: 'keep', value: 'keep'  }
  ])('renders $value as $expected', ({ expected, value }) => {
    expect(svg.fmt(value)).toBe(expected)
  })
})

describe('between', () => {
  it('reads the point a share of the way from one point to another', () => {
    expect(svg.between([0, 10], [4, 2], 0.25)).toStrictEqual([1, 8])
  })
})

describe('pairsOf', () => {
  it('reads a flat run of coordinates as its points, a lone value left over', () => {
    expect(svg.pairsOf([1, 2, 3, 4, 5])).toStrictEqual([[1, 2], [3, 4]])
  })
})

describe('flag', () => {
  it.each([[true, ''], [false, undefined]] as const)('marks a state an element is in as an empty attribute (%s)', (on, written) => {
    expect(svg.flag(on)).toBe(written)
  })
})

describe('escape', () => {
  it('turns every character that would end an attribute into its entity', () => {
    expect(svg.escape('a"b&c<d>e')).toBe('a&quot;b&amp;c&lt;d&gt;e')
  })
})

describe('el', () => {
  it('closes an element on itself where it carries no children', () => {
    expect(svg.el('path', { d: 'M0 0' })).toBe('<path d="M0 0"/>')
  })

  it('rounds a numeric attribute and wraps any children it is given', () => {
    expect(svg.el('g', { x: 1.239 }, ['<path/>'])).toBe('<g x="1.2"><path/></g>')
  })

  it('escapes a value that would otherwise end the attribute early', () => {
    expect(svg.el('circle', { 'aria-label': 'a "quoted" <name>' }))
      .toBe('<circle aria-label="a &quot;quoted&quot; &lt;name&gt;"/>')
  })
})

describe('the shapes a drawing is built from', () => {
  it.each([
    { built: svg.circle([1, 2], 3, { class: 'dot' }), expected: '<circle class="dot" cx="1" cy="2" r="3"/>' },
    { built: svg.cross([10, 10], 3),                   expected: 'M7 7 L13 13 M13 7 L7 13'                  },
    { built: svg.level(5, 1, 2),                       expected: 'M1 5 H2'                                  },
    { built: svg.plumb(5, 1, 2),                       expected: 'M5 1 V2'                                  },
    { built: svg.polygon([[0, 0], [4, 0], [4, 3]]),    expected: 'M0 0 L4 0 L4 3 Z'                         },
    { built: svg.trail([[0, 1], [2.25, 3]]),           expected: 'M0 1 L2.3 3'                              },
    { built: svg.trail([[0, 1], [2, 3]], 'L'),         expected: 'L0 1 L2 3'                                },
    { built: svg.xy([-0.04, 1.25]),                    expected: '0 1.3'                                    }
  ])('writes $expected', ({ built, expected }) => {
    expect(built).toBe(expected)
  })

  it('roots a document over its box, in the SVG namespace', () => {
    expect(svg.root([0, -1.25, 30, 32], { role: 'img' }, ['<g/>']))
      .toBe('<svg role="img" viewBox="0 -1.2 30 32" xmlns="http://www.w3.org/2000/svg"><g/></svg>')
  })

  it('turns a corner with room for an arc and leaves a cramped one sharp', () => {
    expect(svg.eased([[0, 0], [10, 0], [10, 10]], 4)).toBe('M0 0L6 0Q10 0 10 4L10 10')
    expect(svg.eased([[0, 0], [2, 0], [2, 2]], 4)).toBe('M0 0L2 0L2 2')
  })
})

describe('the measures a drawing is laid out by', () => {
  it.each([
    { expected: 0,   value: -1  },
    { expected: 0.5, value: 0.5 },
    { expected: 1,   value: 2   }
  ])('holds $value inside the unit span as $expected', ({ expected, value }) => {
    expect(svg.clamp(value)).toBe(expected)
  })

  it('measures the straight distance between two points', () => {
    expect(svg.distance([0, 0], [3, 4])).toBe(5)
  })

  it.each([
    { degrees: 0,   expected: [13, 5] },
    { degrees: 90,  expected: [5, 13] },
    { degrees: 180, expected: [-3, 5] },
    { degrees: -90, expected: [5, -3] }
  ])('stands a point $degrees degrees clockwise from three o’clock', ({ degrees, expected }) => {
    expect(svg.polar([5, 5], 8, degrees).map(value => Math.round(value * 1e9) / 1e9)).toStrictEqual(expected)
  })

  it('samples a curve at every step of its span', () => {
    expect(svg.sampled(0, 4, 2, x => x * 10)).toStrictEqual([[0, 0], [2, 20], [4, 40]])
  })

  it('ends a curve on the end of its span even where the step does not divide it', () => {
    expect(svg.sampled(0, 5, 2, x => x * 10)).toStrictEqual([[0, 0], [2, 20], [4, 40], [5, 50]])
  })

  it('rounds a value to the places it is given, finer than the tenth a drawing takes', () => {
    expect([svg.fixed(0.456, 2), svg.fmt(0.456)]).toStrictEqual(['0.46', '0.5'])
  })

  it('writes a share as a percentage to thousandths, a whole share as 100', () => {
    expect([0.123_456, 1, -0.5].map(svg.percent)).toStrictEqual(['12.346%', '100%', '-50%'])
  })
})

describe('words', () => {
  it('escapes its content, so a drawing built from prose stays well formed', () => {
    expect(svg.words('a & b', { x: 0 })).toBe('<text x="0">a &amp; b</text>')
  })
})

describe('range', () => {
  it.each([
    { expected: [0, 5, 10], from: 0, step: 5, to: 10 },
    { expected: [0],        from: 0, step: 1, to: 0  },
    { expected: [],         from: 5, step: 1, to: 0  }
  ])('walks $from to $to by $step', ({ expected, from, step, to }) => {
    expect(svg.range(from, to, step)).toStrictEqual(expected)
  })

  it('reaches its end where the step divides the span, whatever the floating point', () => {
    expect(svg.range(0, 1, 0.1)).toHaveLength(11)
  })
})

describe('ticks', () => {
  it('draws one subpath per value, across or along', () => {
    expect(svg.ticks([10, 20], 5, 4)).toBe('M10 5 v4 M20 5 v4')
    expect(svg.ticks([10], 5, 4, false)).toBe('M5 10 h4')
  })
})

describe('reaches', () => {
  it.each([
    { centers: [0, 40, 100], expected: [[9, 9], [9, 9], [9, 9]], name: 'reaches its full half where its neighbors sit apart' },
    { centers: [10, 0, 4],   expected: [[3, 9], [9, 2], [2, 3]], name: 'stops halfway to a near neighbor, in the order the centers take' },
    { centers: [5, 5],       expected: [[9, 0], [0, 9]],         name: 'meets a neighbor at the same place without reaching past it' }
  ])('$name', ({ centers, expected }) => {
    expect(svg.reaches(centers, 9)).toStrictEqual(expected)
  })
})

describe('scoped', () => {
  it('gives every id and every reference to one the same suffix, and nothing else', () => {
    const drawn = '<clipPath id="tr-paper"/><g clip-path="url(#tr-paper)"><textPath href="#tr-path"/>'
                + '<path class="tr-id" fill="url(#tr-cone)"/></g>'
    expect(svg.scoped(drawn, 'here')).toBe(
        '<clipPath id="tr-paper-here"/><g clip-path="url(#tr-paper-here)"><textPath href="#tr-path-here"/>'
      + '<path class="tr-id" fill="url(#tr-cone-here)"/></g>'
    )
  })
})

describe('drawnIn', () => {
  const file = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 144"><style>.m{fill:#5069ad}</style>'
             + '<path class="m" d="M0 0h1"/></svg>\n'

  it('reads the file’s box and what it draws, leaving the sheet that colors it behind', () => {
    expect(svg.drawnIn(file)).toStrictEqual({
      across  : 260,
      box     : [0, 0, 260, 144],
      down    : 144,
      inked   : '<path class="m" d="M0 0h1"/>',
      viewBox : '0 0 260 144'
    })
  })

  it.each([
    { file: '<svg><path/></svg>',            message: 'the file carries no viewBox' },
    { file: '<svg viewBox="0 0 1 1"></svg>', message: 'the file draws nothing'      }
  ])('refuses a broken file, saying $message', ({ file: broken, message }) => {
    expect(() => svg.drawnIn(broken)).toThrow(message)
  })
})

describe('the live elements a moving drawing is made of', () => {
  it('makes an element in the SVG namespace, setting its words and every attribute that holds a value', () => {
    const parent = svg.node('g')
    const made   = svg.node('text', { 'class': 'a', 'hidden': false, 'opacity': 0.125, 'text': 'h', 'x': null, 'y': undefined }, parent)
    expect(made.namespaceURI).toBe('http://www.w3.org/2000/svg')
    expect(made.parentNode).toBe(parent)
    expect([made.textContent, made.getAttribute('class'), made.getAttribute('opacity')]).toStrictEqual(['h', 'a', '0.125'])
    expect(['hidden', 'x', 'y'].map(name => made.hasAttribute(name))).toStrictEqual([false, false, false])
  })

  it('writes each fraction whole, where markup a drawing writes rounds it to a tenth', () => {
    const made = svg.node('circle')
    svg.assign(made, { r: 1.234_56 })
    expect(made.getAttribute('r')).toBe('1.23456')
    expect(svg.circle([0, 0], 1.234_56)).toContain('r="1.2"')
  })

  it('sets markup into its parent as live elements and hands back the first', () => {
    const parent = svg.node('g')
    const first  = svg.inserted(`${svg.circle([1, 2], 3)}${svg.circle([4, 5], 6)}`, parent)
    expect(first.tagName).toBe('circle')
    expect(first.parentNode).toBe(parent)
    expect(parent.children).toHaveLength(2)
  })
})

it('rounds every value of an element’s attributes to a tenth, leaving words as they stand', () => {
  expect(svg.formatted({ cx: 71.26759999999999, d: 'M0 0', r: 1.6, y: -0.04 }))
    .toStrictEqual({ cx: '71.3', d: 'M0 0', r: '1.6', y: '0' })
})
