import { describe, expect, it } from 'vitest'

import { declaredIn } from './declared.ts'

describe('the styles a page sets on its elements', () => {
  it('reads a color written in any space, or named in a token run', () => {
    expect(declaredIn('color: oklch(0.5 0.1 200); --x: red; box-shadow: 0 0 var(--tm-space-2) red; '
                    + 'fill: color(display-p3 0.2 0.4 0.6)').flatMap(one => one.tints))
      .toStrictEqual(['color: #00747aff', '--x: #ff0000ff', 'box-shadow: #ff0000ff', 'fill: #1b689dff'])
  })

  it('leaves a length that places or sizes a box, and an opacity, to the widget working it out', () => {
    const read = declaredIn('width: 14ch; transform: translateY(-28px); opacity: 0.235; stroke-width: 2.4px; --tm-x: 3px')
    expect(read.filter(one => !one.worked).flatMap(one => one.written))
      .toStrictEqual(['stroke-width: 2.4px', '--tm-x: 3px'])
  })
})
