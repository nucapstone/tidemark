import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import * as swatch          from '../../lib/markdown/swatch.ts'
import { measurementChain } from '../../lib/shared/drawing/drawings.ts'
import * as paint           from '../../lib/shared/drawing/paint.ts'
import { CHART }            from '../../lib/shared/drawing/schemas.ts'
import { OPEN }             from '../../theme/components/gauges/coast-map.ts'
import { stylesIn }         from '../common/markup.ts'
import * as sheet           from '../common/sheet.ts'

/**
 * Every frame standing on the surface a widget lays, by the class its rule
 * names, beside the opaque ground it takes wherever the surface is unset.
 */
const FRAMES = {
  'tm-reading-record'   : ['--tr-ground'],
  'tm-reading-sketch'   : ['--tr-ground'],
  'tm-reading-terminal' : ['--vp-code-block-bg']
} as const
const STYLES = new URL('../../theme/styles/', import.meta.url)
/**
 * Every surface the front page's widgets lay over the water, by the class its
 * rule names, beside the opaque ground it takes wherever the surface is unset.
 */
const WIDGETS = {
  'tm-input' : ['--vp-c-bg-soft'],
  'tm-sheer' : ['--vp-c-bg']
} as const
// VitePress's own steps, at which its default theme rearranges the page, written in rem as it writes them.
const WIDTHS  = new Set(['40rem', '48rem', '60rem'])
const painted = paint.themedCss()
const SHEETS  = fs.globSync('**/*.css', { cwd: STYLES })
  .map(name => fs.readFileSync(new URL(name, STYLES), 'utf8'))
  .join('\n')
const laid = sheet.readersOf(SHEETS, '--tm-sheer')

/**
 * Whether a class belongs to the drawings' own namespace.
 */
const drawn = (name: string): boolean => name === 'tr' || name.startsWith('tr-')

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(sheet.classesIn(SHEETS)).toContain(paint.PLATE_MARK)
    expect(sheet.declaredFor(SHEETS, paint.PLATE_MARK).width?.percent).toBe(100)
  })

  // The build rewrites every asset to a hashed `/assets/` address, so a drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = sheet.attributesIn(SHEETS)
    expect(keyed.map(one => one.name)).not.toContain('src')
    expect(keyed.map(one => one.name)).not.toContain('href')
    expect(keyed.map(one => one.value).join(' ')).not.toMatch(/figures\/|\/assets\//u)
  })

  it('gives the committed file its own rules and the embedded drawing none', () => {
    const drawing = measurementChain()
    expect(stylesIn(paint.standalone(drawing))).toHaveLength(1)
    expect(stylesIn(paint.embedded(drawing, 'a stretch of water'))).toStrictEqual([])
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(sheet.declaredFor(painted, 'tr-paper').fill?.reads).toContain('--tr-ground')
    expect(sheet.declaredFor(painted, 'dark', 'tr')['--tr-ground']).toBeDefined()
  })

  it('paints no drawing on the page by the reader’s scheme, only by the dark class the site sets', () => {
    expect([...sheet.schemedIn(`${SHEETS}\n${painted}`)].filter(drawn)).toStrictEqual([])
  })

  it('leaves the committed file, which no page sheet reaches, to follow the reader’s scheme', () => {
    const [own] = stylesIn(paint.standalone(measurementChain()))
    expect([...sheet.schemedIn(own!)].filter(drawn)).not.toStrictEqual([])
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const { bottom } = sheet.declaredFor(SHEETS, 'tm-chart-key')
    expect(bottom?.percent).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(sheet.attributesIn(SHEETS).filter(one => one.name === OPEN)).not.toStrictEqual([])
  })

  it('sets a card’s coordinates on the card surface rather than on the name band', () => {
    expect(sheet.declaredFor(SHEETS, 'tm-station-coords').background?.reads).toContain('--vp-c-bg-elv')
  })
})

describe('the widths the sheets switch at', () => {
  it('switches only where VitePress itself rearranges the page, in the unit it writes', () => {
    expect(sheet.widthsIn(SHEETS).filter(width => !WIDTHS.has(width))).toStrictEqual([])
  })

  it('reads each width a query asks about, both ends of a range among them', () => {
    expect(sheet.widthsIn('@media (width < 40rem) { a { b: c } } '
                        + '@media (60rem <= width < 80rem) { a { b: c } }'))
      .toStrictEqual(['40rem', '60rem', '80rem'])
  })
})

describe('the motion the sheets set', () => {
  it('takes every duration from the timing record, so reduced motion reaches each one', () => {
    expect(sheet.timesIn(SHEETS)).toStrictEqual([])
  })

  it('finds a literal time wherever a transition or an animation writes one', () => {
    expect(sheet.timesIn('.a { --slow: 300ms; transition: color 200ms var(--slow); '
                       + 'animation-delay: 1s; }'))
      .toStrictEqual(['--slow: 300ms', 'transition: 200ms', 'animation-delay: 1000ms'])
  })
})

describe('the swatch a hex the palette holds opens on', () => {
  it('paints the swatch from the color the swatch rule sets on its code span', () => {
    expect(sheet.declaredFor(SHEETS, swatch.SWATCH_MARK).background?.reads).toStrictEqual([swatch.SWATCH_COLOR])
  })
})

describe('a length’s letter a component sets', () => {
  it.each(['tm-key-letter', 'tm-terms-letter'])('leaves the face of %s to the letter’s own mark', name => {
    const set = Object.keys(sheet.declaredFor(SHEETS, name))
    expect(set.filter(one => ['font', 'font-family', 'font-style'].includes(one))).toStrictEqual([])
  })
})

describe('the sheer surface', () => {
  const grounds = sheet.fallbacksOf(SHEETS, '--tm-sheer')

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
    expect(sheet.fallbacksOf(SHEETS, name).filter(([, ground]) => ground.length !== 1)).toStrictEqual([])
  })

  it('leaves the sheer surface unset where a reader asks for less transparency or more contrast', () => {
    expect(sheet.unsetIn(SHEETS)).toContainEqual({
      names   : ['--tm-sheer', '--tm-on-sheer'],
      queries : [['prefers-reduced-transparency: reduce'], ['prefers-contrast: more']]
    })
  })

  it('reads the default theme’s faintest gray only off the front page, in the cadence and graph', () => {
    expect(sheet.readersOf(SHEETS, '--vp-c-text-3'))
      .toStrictEqual(new Set(['tm-cadence-label', 'tm-caps', 'tm-dag-waterline', 'vp-doc']))
  })

  it.each([
    { names: ['tm-reading-sketch', 'tr-plate'], sets: 'background' },
    { names: ['tm-reading-sketch', 'tr-paper'], sets: 'fill'       },
    { names: ['tm-reading-terminal'],           sets: 'background' }
  ])('clears the ground laid last under $names', ({ names, sets }) => {
    expect(sheet.declaredFor(SHEETS, ...names)[sets]?.reads).toStrictEqual([])
  })

  it.each([
    { names: ['tm-input-title', 'a'],      reads: '--vp-c-brand-2',     sets: 'an input title’s link'      },
    { names: ['tm-team-words', 'a'],       reads: '--vp-c-brand-2',     sets: 'a link in the team’s words' },
    { names: ['tm-stamp'],                 reads: '--tm-cashmere-text', sets: 'a stamp’s words'            },
    { names: ['tm-sum-op'],                reads: '--vp-c-text-2',      sets: 'a sum’s operators'          }
  ])('sets $sets on the sheer surface in $reads', ({ names, reads }) => {
    expect(sheet.declaredFor(SHEETS, ...names).color?.reads).toStrictEqual([reads])
  })
})

describe('the frames standing on the sheer surface', () => {
  const standing = sheet.fallbacksOf(SHEETS, '--tm-on-sheer')
  const stood    = sheet.readersOf(SHEETS, '--tm-on-sheer')

  it.each(Object.keys(FRAMES))(
    'lays no second surface under %s, which stands on the one beneath it',
    frame => {
      expect(laid).not.toContain(frame)
      expect(stood).toContain(frame)
    }
  )

  it.each(Object.entries(FRAMES))(
    'falls back under %s on its own opaque ground',
    (frame, ground) => {
      // A later rule naming the frame replaces an earlier one, as the terminal's own rule does.
      expect(Object.fromEntries(standing)[frame]).toStrictEqual(ground)
    }
  )

  it('lays nothing beneath a frame wherever the surface is set, so the surface is laid once', () => {
    expect(sheet.declaredFor(sheet.unqueried(SHEETS))['--tm-on-sheer']?.values).toStrictEqual(['transparent'])
  })
})

describe('where the sheer surface begins and ends', () => {
  it.each(['tm-reading', 'tm-reading-staff', 'tm-strip', 'tm-team'])(
    'lays no second surface under %s, which the shared class lays once',
    widget => {
      expect(laid).not.toContain(widget)
    }
  )

  it('sets the opening words on the page’s own ground rather than on the surface', () => {
    expect(laid).not.toContain('tm-opening')
    expect(sheet.declaredFor(SHEETS, 'tm-opening-strip', 'tm-opening')['border-image-source']?.reads)
      .toStrictEqual(['--vp-c-bg'])
  })

  it('eases the page’s own ground out past the opening words’ last line', () => {
    const laying = sheet.declaredFor(SHEETS, 'tm-opening-strip', 'tm-opening')
    const [stop] = laying['border-image-source']!.values
    // The outset's top is a bare `0`, which holds no length, so its values read its right, bottom, and left.
    expect(laying['border-image-outset']!.values).toStrictEqual(['100vw', stop, '100vw'])
    expect(laying['border-image-source']!.values).toStrictEqual([stop, 'transparent'])
  })

  it('eases the surface out below a widget as it eases in above', () => {
    const laying           = sheet.declaredFor(SHEETS, 'tm-sheer')
    const [above, , below] = laying['border-image-outset']!.values
    expect(below).toBe(above)
    expect(laying['border-image-source']!.values).toStrictEqual(['transparent', above, above, 'transparent'])
  })

  it.each([{ names: ['tm-opening-strip', 'tm-opening'] }, { names: ['tm-sheer'] }])(
    'fills the ground laid under $names rather than framing only its edge',
    ({ names }) => {
      expect(sheet.declaredFor(SHEETS, ...names)['border-image-slice']?.values).toStrictEqual(['fill'])
    }
  )

  it('keeps as much room below the key’s last line as above its first', () => {
    const [above, below] = sheet.declaredFor(SHEETS, 'tm-key-rack')['padding-block']!.values
    expect(below).toBe(above)
  })
})

describe('the classes a sheet reads', () => {
  it('takes no class a selector asks an element to lack', () => {
    expect(sheet.declaredFor(':not(.dark) .tr { --tr-ground: red }', 'dark', 'tr')).toStrictEqual({})
  })

  it('reads a percentage as the round figure the sheet wrote', () => {
    expect(sheet.declaredFor('.tr-plate { width: 2% }', 'tr-plate').width?.percent).toBe(2)
  })

  it('reads what each reading of a property falls back on, beside each class its rule names', () => {
    expect(sheet.fallbacksOf('.a, .b { color: var(--x, var(--y)) } .a { background: var(--x) }', '--x'))
      .toStrictEqual([['a', ['--y']], ['b', ['--y']], ['a', []]])
  })

  it('reads a property a query leaves unset beside the features it asks about, and no other value', () => {
    expect(sheet.unsetIn('@media (prefers-contrast: more) { :root { --x: initial; --y: red } }'))
      .toStrictEqual([{ names: ['--x'], queries: [['prefers-contrast: more']] }])
  })

  it('marks each feature a `not` negates, whether the `not` leads the query or wraps the feature', () => {
    expect(sheet.unsetIn('@media not all and (hover: hover), (not (color)) { :root { --x: initial } }'))
      .toStrictEqual([{ names: ['--x'], queries: [['not hover: hover'], ['not color']] }])
  })
})
