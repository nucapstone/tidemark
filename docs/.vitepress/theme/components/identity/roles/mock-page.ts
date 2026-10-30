import { type VNode, h } from 'vue'

import { contoursAt, inkAt } from '../../../../lib/shared/front/contours/contours.ts'
import { DEPTHS }            from '../../../../lib/shared/front/contours/schemas.ts'
import * as palette          from '../../../../lib/shared/identity/palette.ts'
import { WIDGETS }           from '../../../../lib/shared/identity/schemas.ts'
import { SECTIONS }          from '../../../../lib/shared/site/registries.ts'
import { MARKS }             from '../../../shared/marks.ts'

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
const body = ({ ground, words }: Painter): VNode => ground('surface', 'tm-mock-main', 'page', [
  h('div', { class: 'tm-mock-title' }, [
    words('ink', 'The Gauge Series'),
    ground('card', 'tm-mock-badge', 'tint', 'new')
  ]),
  h('div', {}, [
    words('ink', 'Each gauge reports every six minutes,'),
    h('div', { class: 'tm-pennant tm-pennant-flown' }, [
      h('div', { class: 'tm-pennant-cloth' }, [ground('card', 'tm-pennant-figure tm-pennant-filled tm-mock-cite', 'cite', '1')])
    ]),
    words('ink', ' and '),
    words('link', 'a link', 'tm-mock-link'),
    words('ink', ' turns to '),
    words('deep', 'this', 'tm-mock-link'),
    words('ink', ' under the pointer.')
  ]),
  h('div', { class: 'tm-mock-caption' }, [words('quiet', 'A caption, set back from the body.')]),
  ground('rule', 'tm-mock-rule', 'rule'),
  ground('card', 'tm-mock-card', 'elevated', 'A card above the page.'),
  h('div', { class: 'tm-mock-water' }, [
    h('svg', { preserveAspectRatio: 'none', viewBox: `0 0 ${DEPTHS.span} ${DEPTHS.height}` },
      WATER.map((line, index) => h('path', { d: line, style: inked(index) }))),
    ground('card', 'tm-mock-sheer', 'sheer', 'A widget over the water.')
  ])
])

/**
 * The stroke one of the water's lines takes, as the front page draws it, at the
 * stroke weight the site declares for its width.
 */
function inked(index: number): Record<string, string> {
  const ink = inkAt(index)
  return {
    opacity     : String(ink.opacity),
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
  const part = (marked: Marked, role: Role, children?: string | VNode[], named?: string): VNode =>
    h(marked === 'words' ? 'span' : 'div', {
      class       : [named, `tm-mark-${marked}`, { 'tm-mark-lit': role === lit }],
      'data-role' : role,
      style       : { [marked === 'words' ? 'color' : 'background']: palette.swatch(role) }
    }, children)
  return {
    ground : (marked, named, role, children) => part(marked, role, children, named),
    words  : (role, words, named) => part('words', role, words, named)
  }
}

/**
 * The page's sidebar, the name of the section that sets out the data above two
 * of its pages in quiet text.
 */
const side = ({ ground, words }: Painter): VNode => ground('surface', 'tm-mock-side', 'sunken', [
  h('b', {}, SECTIONS.find(section => section.slug === 'data')!.label),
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
  const drawn   = { ...palette.scopedTo(scheme), '--tm-roles-hue': palette.swatch(WIDGETS.roles.marker.hue) }
  return h('div', { 'aria-hidden': 'true', class: 'tm-mock', style: drawn }, [
    painted.ground('surface', 'tm-mock-nav', 'raised', [
      h('img', { alt: '', src: MARKS.monogram }),
      h('span', { class: 'tm-caps' }, scheme)
    ]),
    h('div', { class: 'tm-mock-body' }, [side(painted), body(painted)])
  ])
}
