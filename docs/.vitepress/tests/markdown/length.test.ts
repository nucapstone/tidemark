import { describe, expect, it } from 'vitest'

import { lengthMark } from '../../lib/markdown/length.ts'
import { lettered }   from '../../lib/shared/drawing/letters.ts'
import * as paint     from '../../lib/shared/drawing/paint.ts'
import * as markup    from '../common/harness/markup.ts'
import { renderer }   from '../common/site/renderer.ts'

const md = await renderer(lengthMark)

const set = (source: string): string[] => markup.elementsIn(md.render(source))
  .filter(one => one.node.tag === 'var')
  .map(one => markup.classesOf(one.node).join(' '))

describe('setting a length where a page writes it', () => {
  it.each(Object.keys(paint.LENGTHS) as paint.Length[])('sets *%s* as the length it names', length => {
    expect(md.render(`so *${length}* grows.`))
      .toBe(`<p>so <var class="${lettered(length)}">${length}</var> grows.</p>\n`)
  })

  it.each(['*h*', 'the drawing\n*h*'])('sets %j, where no word runs into the letter', source => {
    expect(set(source)).toStrictEqual([lettered('h')])
  })

  it('sets every length a sentence names, whichever mark opens the italic', () => {
    expect(set('*h* and _d_ give *z*, as [*h*](../index.md) does'))
      .toStrictEqual([lettered('h'), lettered('d'), lettered('z'), lettered('h')])
  })

  it('leaves a heading alone, since its words reach the page outline', () => {
    expect(set('# The *h* Term\n\nthen *h*')).toHaveLength(1)
  })

  it.each(['`*h*`', '`h`', '*`h`*'])('leaves %s in code as the page wrote it', source => {
    expect(set(`the letter ${source}`)).toStrictEqual([])
  })

  it.each(['*h`x`*', '*`x`h*'])('leaves %s, whose italic holds more than the letter', source => {
    expect(set(source)).toStrictEqual([])
  })

  it.each(['a*h*b', '*h*ello', 'pre-*h*', '*h*-fold'])('reads %s as part of a longer word', source => {
    expect(set(source)).toStrictEqual([])
  })

  it.each(['*hd*', '*x*', '**h**', 'h alone'])('leaves %s, which sets no length in italics', source => {
    expect(set(source)).toStrictEqual([])
  })
})
