import { describe, expect, it } from 'vitest'

import * as swatch           from '../../../../lib/markdown/swatch.ts'
import * as paint            from '../../../../lib/shared/drawing/paint.ts'
import { CHART }             from '../../../../lib/shared/drawing/schemas.ts'
import { ENTRIES }           from '../../../../lib/shared/front/strip/strip.ts'
import { OPEN }              from '../../../../theme/controls/card.ts'
import { COMMITTED, THEMED } from '../../../common/drawing/drawn.ts'
import { stylesIn }          from '../../../common/harness/markup.ts'
import { Sheet }             from '../../../common/sheet/sheet.ts'
import { WRITTEN }           from '../../../common/sheet/written.ts'

/**
 * Every frame standing on the surface a widget lays, by the class its rule
 * names, beside the opaque ground it takes wherever the surface is unset.
 */
const FRAMES = {
  'tm-soundings-address' : ['--tr-ground'],
  'tm-soundings-browser' : ['--tr-ground'],
  'tm-soundings-window'  : ['--tr-ground']
} as const
/**
 * Every surface the front page lays over the water, by the class its rule
 * names, beside the opaque ground it takes wherever the surface is unset.
 */
const WIDGETS = {
  'tm-bubble'      : ['--vp-c-bg-soft'],
  'tm-strip-plate' : ['--vp-c-bg']
} as const
// VitePress's own steps, at which its default theme rearranges the page, written in rem as it writes them.
const WIDTHS  = new Set(['40rem', '48rem', '60rem', '80rem'])
const SHEETS  = Sheet.read(WRITTEN.map(sheet => sheet.css).join('\n'))
const laid = SHEETS.readersOf('--tm-sheer')

/**
 * The opacity each rule naming every one of `names` dims a mark to wherever a
 * mark carries the attribute the rule matches on, whatever its value.
 */
const dimmedBy = (sheet: Sheet, ...names: string[]): (number | undefined)[] => sheet.rules
  .filter(rule => rule.names(...names) && rule.attributes.length > 0
    && rule.attributes.every(({ value }) => value === undefined))
  .map(opacityOf)

const opacityOf = (rule: Sheet['rules'][number]): number | undefined =>
  rule.declared.find(one => one.name === 'opacity')?.amount

/**
 * Every rule naming every one of `names` that sets a mark whole again.
 */
const wholeBy = (sheet: Sheet, ...names: string[]): Sheet['rules'] =>
  sheet.rules.filter(rule => rule.names(...names) && opacityOf(rule) === 1)

/**
 * Whether a class belongs to the drawings' own namespace.
 */
const drawn = (name: string): boolean => name === 'tr' || name.startsWith('tr-')

describe('the stylesheets the theme serves', () => {
  it('sizes a drawing under the same class the renderer marks it with', () => {
    expect(SHEETS.classes).toContain(paint.PLATE_MARK)
    expect(SHEETS.declaredFor(paint.PLATE_MARK).width?.percent).toBe(100)
  })

  // The build rewrites every asset to a hashed `/assets/` address, so a drawing is reached by its class.
  it('keys no rule on an address the build rewrites', () => {
    const keyed = SHEETS.attributes
    expect(keyed.map(one => one.name)).not.toContain('src')
    expect(keyed.map(one => one.name)).not.toContain('href')
    expect(keyed.map(one => one.value).join(' ')).not.toMatch(/figures\/|\/assets\//u)
  })

  it('gives the committed file its own rules and the embedded drawing none', () => {
    const { drawing, file } = COMMITTED.measurement_sum!
    expect(stylesIn(file)).toHaveLength(1)
    expect(stylesIn(paint.embedded(drawing, 'a stretch of water'))).toStrictEqual([])
  })

  it('paints a drawing paper from a custom property the dark class redefines', () => {
    expect(THEMED.declaredFor('tr-paper').fill?.reads).toContain('--tr-ground')
    expect(THEMED.declaredFor('dark', 'tr')['--tr-ground']).toBeDefined()
  })

  it('paints no drawing on the page by the reader’s scheme, only by the dark class the site sets', () => {
    expect([...SHEETS.schemed, ...THEMED.schemed].filter(drawn)).toStrictEqual([])
  })

  it('leaves the committed file, which no page sheet reaches, to follow the reader’s scheme', () => {
    const [own] = stylesIn(COMMITTED.measurement_sum!.file)
    expect([...Sheet.read(own!).schemed].filter(drawn)).not.toStrictEqual([])
  })

  it('lifts the chart key clear of the rail the plate draws at its foot, at every width', () => {
    const { bottom } = SHEETS.declaredFor('tm-chart-key')
    expect(bottom?.percent).toBeGreaterThan(100 * CHART.inset / CHART.height)
  })

  it('grows a gauge under the very mark the map puts on the one whose card is open', () => {
    expect(SHEETS.attributes.filter(one => one.name === OPEN)).not.toStrictEqual([])
  })

  it('sets a card’s coordinates on the card surface rather than on the name band', () => {
    expect(SHEETS.declaredFor('tm-station-coords').background?.reads).toContain('--vp-c-bg-elv')
  })
})

describe('the widths the sheets switch at', () => {
  it('switches only where VitePress itself rearranges the page, in the unit it writes', () => {
    expect(SHEETS.widths.filter(width => !WIDTHS.has(width))).toStrictEqual([])
  })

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

describe('the motion the sheets set', () => {
  it('takes every duration from the timing record, so reduced motion reaches each one', () => {
    expect(SHEETS.times).toStrictEqual([])
  })

  it('finds a literal time wherever a transition or an animation writes one', () => {
    expect(Sheet.read('.a { --slow: 300ms; transition: color 200ms var(--slow); '
                    + 'animation-delay: 1s; }').times)
      .toStrictEqual(['--slow: 300ms', 'transition: 200ms', 'animation-delay: 1000ms'])
  })
})

describe('the swatch a hex the palette holds opens on', () => {
  it('paints the swatch from the color the swatch rule sets on its code span', () => {
    expect(SHEETS.declaredFor(swatch.SWATCH_MARK).background?.reads).toStrictEqual([swatch.SWATCH_COLOR])
  })
})

describe('a length’s letter a component sets', () => {
  it.each(['tm-key-letter', 'tm-terms-letter'])('leaves the face of %s to the letter’s own mark', name => {
    const set = Object.keys(SHEETS.declaredFor(name))
    expect(set.filter(one => ['font', 'font-family', 'font-style'].includes(one))).toStrictEqual([])
  })
})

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

  it('reads the default theme’s faintest gray only off the front page, in the cadence and graph', () => {
    expect(SHEETS.readersOf('--vp-c-text-3')).toStrictEqual(new Set([
      'tm-cadence-label', 'tm-caps', 'tm-dag-line-ghost', 'tm-dag-line-prompt', 'tm-dag', 'tm-dag-box',
      'tm-dag-waterline', 'vp-doc'
    ]))
  })

  it.each([
    { names: ['tm-input-title', 'a'],      reads: '--vp-c-brand-2',     sets: 'an input title’s link'      },
    { names: ['tm-stamp'],                 reads: '--tm-cashmere-text', sets: 'a stamp’s words'            },
    { names: ['tm-sum-op'],                reads: '--vp-c-text-2',      sets: 'a sum’s operators'          }
  ])('sets $sets on the sheer surface in $reads', ({ names, reads }) => {
    expect(SHEETS.declaredFor(...names).color?.reads).toStrictEqual([reads])
  })
})

describe('the frames standing on the sheer surface', () => {
  const standing = SHEETS.fallbacksOf('--tm-on-sheer')
  const stood    = SHEETS.readersOf('--tm-on-sheer')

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
    expect(SHEETS.unqueried.declaredFor()['--tm-on-sheer']?.values).toStrictEqual(['transparent'])
  })
})

describe('where the sheer surface begins and ends', () => {
  it.each([
    'tm-input', 'tm-key-tile', 'tm-key-tiles', 'tm-soundings', 'tm-soundings-held', 'tm-soundings-panel',
    'tm-soundings-staff', 'tm-strip', 'tm-team', 'tm-team-disk', 'tm-team-partners'
  ])('lays no surface of its own under %s, which stands on the bubble or the band beneath it', widget => {
    expect(laid).not.toContain(widget)
  })

  it('sets the opening words on the page’s own ground rather than on the surface', () => {
    expect(laid).not.toContain('tm-opening')
    expect(SHEETS.declaredFor('tm-opening-strip', 'tm-opening')['border-image-source']?.reads)
      .toStrictEqual(['--vp-c-bg'])
  })

  it('eases the page’s own ground out past the opening words’ last line', () => {
    const laying = SHEETS.declaredFor('tm-opening-strip', 'tm-opening')
    const [stop] = laying['border-image-source']!.values
    // The outset's top is a bare `0`, which holds no length, so its values read its right, bottom, and left.
    expect(laying['border-image-outset']!.values).toStrictEqual(['100vw', stop, '100vw'])
    expect(laying['border-image-source']!.values).toStrictEqual([stop, 'transparent'])
  })

  it('eases the surface out below the strip’s drawing as it eases in above', () => {
    const laying           = SHEETS.declaredFor('tm-strip-plate')
    const [above, , below] = laying['border-image-outset']!.values
    expect(below).toBe(above)
    expect(laying['border-image-source']!.values).toStrictEqual(['transparent', above, above, 'transparent'])
  })

  it.each([{ names: ['tm-opening-strip', 'tm-opening'] }, { names: ['tm-strip-plate'] }])(
    'fills the ground laid under $names rather than framing only its edge',
    ({ names }) => {
      expect(SHEETS.declaredFor(...names)['border-image-slice']?.values).toStrictEqual(['fill'])
    }
  )

  it('starts the key’s tiles where the surface beneath the drawing has eased out', () => {
    const [eased] = SHEETS.declaredFor('tm-strip-plate')['border-image-outset']!.values
    expect(new Set(SHEETS.declaredFor('tm-strip').gap?.values)).toStrictEqual(new Set([eased]))
  })
})

describe('lighting an entry of the strip’s key', () => {
  it('dims every mark the key names by as much as the error frames’ focus dims', () => {
    expect(dimmedBy(SHEETS, 'tm-strip', 'tm-strip-plate')).toStrictEqual(dimmedBy(THEMED, 'tr-focus'))
  })

  it('keeps every mark of the entry a reader points at whole, for each entry the key sets out', () => {
    const whole = wholeBy(SHEETS, 'tm-strip', 'tm-strip-plate')
    expect(whole.flatMap(rule => rule.attributes)).toStrictEqual(ENTRIES.flatMap(entry =>
      [{ name: 'data-lit', value: entry }, { name: 'data-entry', value: entry }]))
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
