import { describe, expect, it } from 'vitest'

import { Sheet } from './sheet.ts'

describe('the widths a sheet reads', () => {
  it('reads each width a query asks about, both ends of a range among them', () => {
    expect(Sheet.read('@media (width < 40rem) { a { b: c } } '
                    + '@media (60rem <= width < 80rem) { a { b: c } }').widths)
      .toStrictEqual(['40rem', '60rem', '80rem'])
  })
})

describe('the specificity one rule outranks another by', () => {
  it.each([
    ['.a.b', '.a', true], ['.a', '.b', false], [':where(.a.b) .c', '.d', false], [':not(.a.b)', '.c', true],
    [':is(.a, #b)', '.c.d.e', true], [':has(.a.b)', '.c', true], ['a::before', 'a', true],
    ['li:nth-child(2n of .a)', 'li.b', true], ['.x, #y', '.p.q', true]
  ])('counts %s against %s as Selectors Level 4 does', (ours, theirs, wins) => {
    const [one, other] = Sheet.read(`${ours} { a: b } ${theirs} { c: d }`).rules
    expect(one!.outranks(other!)).toBe(wins)
  })
})

describe('the times a sheet reads', () => {
  it('finds a literal time wherever a transition or an animation writes one', () => {
    expect(Sheet.read('.a { --slow: 300ms; transition: color 200ms var(--slow); '
                    + 'animation-delay: 1s; }').times)
      .toStrictEqual(['--slow: 300ms', 'transition: 200ms', 'animation-delay: 1000ms'])
  })
})

describe('the classes a sheet reads', () => {
  it('takes no class a selector asks an element to lack', () => {
    expect(Sheet.read(':not(.dark) .tr { --tr-ground: red }').declaredFor('dark', 'tr')).toStrictEqual({})
  })

  it('reads a percentage and a bare number such as an opacity as the round figures the sheet wrote', () => {
    const read = Sheet.read('.tr-plate { width: 2%; opacity: 0.22 }').declaredFor('tr-plate')
    expect([read.width?.percent, read.opacity?.amount]).toStrictEqual([2, 0.22])
  })

  it('reads what each reading of a property falls back on, beside each class its rule names', () => {
    expect(Sheet.read('.a, .b { color: var(--x, var(--y)) } .a { background: var(--x) }').fallbacksOf('--x'))
      .toStrictEqual([['a', ['--y']], ['b', ['--y']], ['a', []]])
  })

  it('reads a property a query leaves unset beside the features it asks about, and no other value', () => {
    expect(Sheet.read('@media (prefers-contrast: more) { :root { --x: initial; --y: red } }').unset)
      .toStrictEqual([{ names: ['--x'], queries: [['prefers-contrast: more']] }])
  })

  it('marks each feature a `not` negates, whether the `not` leads the query or wraps the feature', () => {
    expect(Sheet.read('@media not all and (hover: hover), (not (color)) { :root { --x: initial } }').unset)
      .toStrictEqual([{ names: ['--x'], queries: [['not hover: hover'], ['not color']] }])
  })
})

describe('the declared values a sheet reads', () => {
  it('reads each length, stroke width, and time a sheet writes out, but no zero and no declared value', () => {
    expect(Sheet.read('.a { gap: 0; margin-top: 2px; stroke-width: 1.5; transition: color 0s 200ms var(--tm-glide); '
                    + 'padding: var(--tm-space-4); --tm-space-4: 4px; --tm-mine: 3px; --tw-x: 3rem }').literals.toSorted())
      .toStrictEqual(['--tm-mine: 3px', '--tw-x: 3rem', 'margin-top: 2px', 'stroke-width: 1.5px', 'transition: 200ms'])
  })

  it('reads each opacity a sheet writes out, a bare utility’s among them, but no zero and no declared value', () => {
    expect(Sheet.read('.a { opacity: 15%; fill-opacity: 0.4; stroke-opacity: 1 } .b { opacity: var(--tm-opacity-30); '
                    + 'fill-opacity: var(--tm-opacity-100); stroke-opacity: 0 }').literals.toSorted())
      .toStrictEqual(['fill-opacity: 0.4', 'opacity: 0.15', 'stroke-opacity: 1'])
  })

  it('reads a length in every unit the parser reads one in', () => {
    expect(Sheet.read('.a { padding-top: 2dvh; margin-left: 3pt; top: 1cqmin }').literals.toSorted())
      .toStrictEqual(['margin-left: 3pt', 'padding-top: 2dvh', 'top: 1cqmin'])
  })

  it('reads each curve and color a sheet writes out, but no declared one and no color painting nothing', () => {
    expect(Sheet.read('.a { transition: color var(--t) ease-in, fill var(--t) var(--tm-glide); color: red; '
                    + 'animation-timing-function: steps(4); transition-timing-function: cubic-bezier(0, 0, 1, 1); '
                    + 'background: transparent; --tr-ink: #123456; fill: var(--tm-ink); '
                    + 'animation: a var(--t) cubic-bezier(0, 0, 1, 1) }').literals.toSorted())
      .toStrictEqual([
        'animation-timing-function: steps(4)', 'animation: cubic-bezier()', 'color: #ff0000ff',
        'transition-timing-function: cubic-bezier(0, 0, 1, 1)', 'transition: ease-in'
      ])
  })

  it('reads the curve a transition written without one eases along, the initial one the parser fills in', () => {
    expect(Sheet.read('.a { transition: opacity 0s }').literals).toStrictEqual(['transition: ease'])
  })

  it('reads every rule outside one cascade layer', () => {
    const sheet = Sheet.read('@layer a { .x { b: c } } @layer b { .y { b: c } } .z { b: c }')
    expect(sheet.outside('b').classes).toStrictEqual(new Set(['x', 'z']))
  })
})

describe('the scales and stacking orders a sheet reads', () => {
  it('reads each scale and stacking order a sheet writes out, a bare utility’s among them, but no declared one', () => {
    expect(Sheet.read('.a { --tw-scale-x: 33%; scale: 1.5; z-index: 7 } .b { z-index: calc(7 * -1) } '
                    + '.c { --tw-scale-x: var(--tm-scale-40); scale: var(--tw-scale-x) var(--tw-scale-y); '
                    + 'z-index: var(--tm-stack-1) } .d { z-index: calc(var(--tm-stack-1) * -1) } '
                    + '.e { z-index: auto; scale: none }').literals.toSorted())
      .toStrictEqual(['--tw-scale-x: 33%', 'scale: 1', 'scale: 1.5', 'scale: 1.5', 'z-index: -1', 'z-index: 7', 'z-index: 7'])
  })

  it('reads the step a mark hands its keyframes, but no declared one', () => {
    expect(Sheet.read('.a { --tm-closed: 0.56; --tm-spread: 2.41 } '
                    + '.b { --tm-closed: var(--tm-scale-55); --tm-spread: var(--tm-scale-240) }').literals.toSorted())
      .toStrictEqual(['--tm-closed: 0.56', '--tm-spread: 2.41'])
  })

  it('reads a scale a keyframe writes out, but no declared one and no other length a keyframe carries', () => {
    const framed = '@keyframes a { from { scale: var(--tm-scale-100); stroke-dashoffset: 1px } to { scale: 1.2 } }'
    expect(new Set(Sheet.read(framed).literals)).toStrictEqual(new Set(['scale: 1', 'scale: 1.2']))
  })
})

describe('the loops a sheet reads', () => {
  it('reads a loop wherever a sheet writes one, as a shorthand or an iteration count, past '
   + 'a custom property', () => {
    const read = Sheet.read('.a { animation-iteration-count: infinite } '
                          + '.b { animation: x 1s linear infinite } '
                          + '.c { animation: x var(--t) linear infinite } .d { animation: x 1s }')
    expect(read.rules.map(rule => rule.declared.some(one => one.loops)))
      .toStrictEqual([true, true, true, false])
  })
})
