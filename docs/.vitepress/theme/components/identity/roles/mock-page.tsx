import { flag }       from '@tidemark/kit/drawing'
import { tv }         from 'tailwind-variants/lite'
import type { VNode } from 'vue'

import { opacityOf }         from '../../../../lib/shared/drawing/paint.ts'
import { contoursAt, inkAt } from '../../../../lib/shared/front/contours/contours.ts'
import { DEPTHS }            from '../../../../lib/shared/front/contours/schemas.ts'
import * as palette          from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }           from '../../../../lib/shared/identity/schemas.ts'
import { SECTIONS }          from '../../../../lib/shared/site/registries.ts'
import { MARKS }             from '../../../shared/marks.tsx'

/**
 * How the marker lays itself on a part of the page, behind its words, across
 * a surface, into a card, or along a rule.
 */
type Marked = 'card' | 'rule' | 'surface' | 'words'

/**
 * A role the page sets a part in, whether it holds one color per scheme or
 * lays one over whatever sits beneath it.
 */
export type Role = palette.RoleName | palette.TranslucentName

/**
 * What draws the parts of the page while one role is lit, meaning a ground
 * laid in a role, which the marker washes or rules, and words set in one,
 * which the marker lies behind.
 */
interface Painter {
  ground : (marked: Exclude<Marked, 'words'>, named: string, role: Role, children?: string | VNode[]) => VNode
  words  : (role: Role, words: string, named?: string) => VNode
}

/**
 * The parts of the page drawn small under one scheme, which declares every
 * role as that scheme sets it, each part painted in its own role: its bar, a
 * sidebar beside the body, a heading carrying a badge, a line of body text, a
 * caption, a rule, a card, and the front page's water at rest beneath a
 * widget on the sheer surface.
 */
const PARTS = tv({
  slots: {
    badge   : 'relative rounded-9 px-7 font-text text-10 leading-18 font-500 text-deep',
    body    : 'grid grid-cols-plated',
    caption : 'text-11.5',
    card    : 'relative rounded-5 border border-rule px-9 py-7 text-11.5 shadow-miniature',
    cite    : 'relative',
    link    : 'underline underline-offset-2',
    main    : 'grid min-w-0 content-start gap-7 px-12 pt-10 pb-14',
    mock    : 'overflow-hidden rounded-6 border border-rule bg-page text-13/1.55 text-ink',
    nav     : 'flex items-center gap-8 border-b border-rule px-12 py-7',
    rule    : 'my-2 h-1',
    scheme  : 'ml-auto caps text-9.6 text-quiet',
    sheer   : 'absolute inset-y-7 right-10 left-19/50 grid items-center rounded-4 px-9 text-11.5 ring-1 ring-rule',
    side    : 'grid content-start gap-4 border-r border-rule p-10 text-11',
    title   : 'flex items-center gap-6 font-title text-15/1.2 font-400',
    water   : 'relative h-44 overflow-hidden rounded-5'
  }
})

/**
 * The marker a role lays in the hue the widget hands it on whatever it colors:
 * behind words as a highlighter lays it, across a surface or into a card as a
 * faint wash, the card's on a layer of its own between its ground and its
 * words, which leaves the card's shadow and its ring as they are, and along a
 * rule at full strength. A link at rest, which any wash behind it would read
 * short of WCAG's ratio for text on the light page, takes the marker as its
 * underline instead.
 */
export const MARKER = tv({
  slots: {
    card    : [
      'isolate after:pointer-events-none after:absolute after:inset-0 after:-z-1 after:corners-inherit after:wash-hue/16',
      'motion-safe:after:transition-opacity motion-safe:after:duration-enter'
    ],
    rule    : 'motion-safe:transition-shadow motion-safe:duration-enter',
    surface : 'motion-safe:transition-shadow motion-safe:duration-enter',
    words   : 'rounded-2 box-decoration-clone motion-safe:transition-all motion-safe:duration-enter'
  },

  variants: {
    lit: {
      false : { card: 'after:opacity-0' },
      link  : { words: 'decoration-hue decoration-3' },
      true  : { card: 'after:opacity-100', rule: 'shadow-ruled', surface: 'shadow-marked', words: 'wash-hue/17 shadow-highlighted' }
    }
  }
})

/**
 * The front page's water at rest, one path per line, as its backdrop draws it
 * before a reader scrolls.
 */
const WATER = contoursAt(0, 0)

/**
 * The page's body, meaning a heading carrying a badge, a line of body text
 * with a citation's pennant under the pointer, a link at rest, and a link under
 * the pointer, then a caption, a rule, a card, and a widget laid over the
 * water.
 */
const body = ({ ground, words }: Painter): VNode => {
  const parts = PARTS()
  return ground('surface', parts.main(), 'page', [
    <div class={parts.title()}>
      {words('ink', 'The Gauge Series')}
      {ground('card', parts.badge(), 'tint', 'new')}
    </div>,
    <div>
      {words('ink', 'Each gauge reports every six minutes,')}
      <div class='tm-pennant tm-pennant-flown'>
        <div class='tm-pennant-cloth'>{ground('card', `tm-pennant-figure tm-pennant-filled ${parts.cite()}`, 'cite', '1')}</div>
      </div>
      {words('ink', ' and ')}
      {words('link', 'a link', parts.link())}
      {words('ink', ' turns to ')}
      {words('deep', 'this', parts.link())}
      {words('ink', ' under the pointer.')}
    </div>,
    <div class={parts.caption()}>{words('quiet', 'A caption, set back from the body.')}</div>,
    ground('rule', parts.rule(), 'rule'),
    ground('card', parts.card(), 'elevated', 'A card above the page.'),
    <div class={parts.water()} data-water=''>
      <svg class='absolute inset-0 size-full' preserveAspectRatio='none' viewBox={`0 0 ${DEPTHS.span} ${DEPTHS.height}`}>
        {WATER.map((line, index) => <path class='fill-none unscaled' d={line} style={inked(index)} />)}
      </svg>
      {ground('card', parts.sheer(), 'sheer', 'A widget over the water.')}
    </div>
  ])
}

/**
 * The stroke one of the water's lines takes, as the front page draws it, at the
 * stroke weight the site declares for its width.
 */
function inked(index: number): Record<string, string> {
  const ink = inkAt(index)
  return {
    opacity     : opacityOf(ink.opacity),
    stroke      : palette.swatch(ink.stroke),
    strokeWidth : palette.declared(`stroke-${ink.width}`)
  }
}

/**
 * What draws the parts of the page while `lit` is the role lit, each part
 * painted in its role, words in the role's color and any other part on a
 * ground of it, and marked wherever its role is the one lit.
 */
function painter(lit: Role): Painter {
  const part = (marked: Marked, role: Role, children?: string | VNode[], named?: string): VNode => {
    const Tag    = marked === 'words' ? 'span' : 'div'
    const marker = role === lit ? marked === 'words' && role === 'link' ? 'link' : true : false
    return (
      <Tag
        class={[named, MARKER({ lit: marker })[marked]()]}
        data-lit={flag(role === lit)}
        data-marked={marked}
        data-role={role}
        style={{ [marked === 'words' ? 'color' : 'background']: palette.swatch(role) }}
      >
        {children}
      </Tag>
    )
  }
  return {
    ground : (marked, named, role, children) => part(marked, role, children, named),
    words  : (role, words, named) => part('words', role, words, named)
  }
}

/**
 * The page's sidebar, the name of the section that sets out the data above two
 * of its pages in quiet text.
 */
const side = ({ ground, words }: Painter): VNode => ground('surface', PARTS().side(), 'sunken', [
  <b class='font-600 text-ink'>{SECTIONS.find(section => section.slug === 'data')!.label}</b>,
  words('quiet', 'Gauge Series'),
  words('quiet', 'Service Records')
])

/**
 * A page of the site drawn small under one scheme, whichever scheme the site
 * shows, where every part stands in the role that colors it, so the marker
 * lays itself in the scheme's own hue on whatever the role `lit` colors. The
 * page is a picture, which a screen reader passes over.
 *
 * Args:
 *   lit    : The role a reader points at.
 *   scheme : The scheme the page is drawn under.
 */
export function mockPage(lit: Role, scheme: palette.Scheme): VNode {
  const painted = painter(lit)
  const parts   = PARTS()
  const drawn   = { ...palette.scopedTo(scheme), '--tm-hue': palette.swatch(WIDGETS.roles.marker.hue) }
  return (
    <div aria-hidden='true' class={parts.mock()} data-mock={scheme} style={drawn}>
      {painted.ground('surface', parts.nav(), 'raised', [
        <img alt='' class='h-18 w-auto' src={MARKS.monogram} />,
        <span class={parts.scheme()}>{scheme}</span>
      ])}
      <div class={parts.body()}>{[side(painted), body(painted)]}</div>
    </div>
  )
}
