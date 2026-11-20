import { describe, expect, it } from 'vitest'

import { SHEETS } from '../../common/sheet/written.ts'

/**
 * Every surface the front page lays over the water, by the class its rule
 * names, beside the opaque ground it takes wherever the surface is unset.
 */
const WIDGETS = { 'footnotes': ['--tm-page'], 'tm-bubble': ['--tm-raised'] } as const
const laid = SHEETS.readersOf('--tm-sheer')

describe('the sheer surface', () => {
  const grounds = SHEETS.fallbacksOf('--tm-sheer')

  it.each(Object.keys(WIDGETS))('lays the sheer surface under %s', widget => {
    expect(laid).toContain(widget)
  })

  it.each(Object.entries(WIDGETS))(
    'reads the sheer surface once under %s, falling back on its own opaque ground',
    (widget, ground) => {
      expect(grounds.filter(([named]) => named === widget)).toStrictEqual([[widget, ground]])
    }
  )

  it.each(['--tm-sheer', '--tm-on-sheer'])('names one opaque ground wherever a rule reads %s', name => {
    expect(SHEETS.fallbacksOf(name).filter(([, ground]) => ground.length !== 1)).toStrictEqual([])
  })

  it('leaves the sheer surface unset where a reader asks for less transparency or more contrast', () => {
    expect(SHEETS.unset).toContainEqual({
      names   : ['--tm-sheer', '--tm-on-sheer'],
      queries : [['prefers-reduced-transparency: reduce'], ['prefers-contrast: more']]
    })
  })

  it.each([
    { names: ['tm-stamp'], reads: '--tm-cashmere-text', sets: 'a stamp’s words' }
  ])('sets $sets on the sheer surface in $reads', ({ names, reads }) => {
    expect(SHEETS.declaredFor(...names).color?.reads).toStrictEqual([reads])
  })
})

describe('the frames standing on the sheer surface', () => {
  it('lays nothing beneath a frame wherever the surface is set, so the surface is laid once', () => {
    expect(SHEETS.unqueried.declaredFor()['--tm-on-sheer']?.values).toStrictEqual(['transparent'])
  })
})

describe('where the sheer surface begins and ends', () => {
  it.each([
    'tm-key-tile', 'tm-key-tiles'
  ])('lays no surface of its own under %s, which stands on the bubble or the band beneath it', widget => {
    expect(laid).not.toContain(widget)
  })
})
