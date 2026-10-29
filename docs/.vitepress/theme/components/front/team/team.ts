import { useData }                                                   from 'vitepress'
import { type VNode, type VNodeChild, computed, defineComponent, h } from 'vue'

import { Calling }               from './calling.ts'
import * as parties              from './parties.ts'
import { joined, listed }        from '../../../../lib/shared/common/listed.ts'
import { badge, column }         from '../../../../lib/shared/front/team/badge.ts'
import { face, reverse }         from '../../../../lib/shared/front/team/disk.ts'
import * as stage                from '../../../../lib/shared/front/team/stage.ts'
import { FRONT_KEY, type Front } from '../../../../lib/shared/site/content-schemas.ts'
import { OFFSITE }               from '../../../../lib/shared/site/constants.ts'

/**
 * Each party's coin face up, under a name no other coin on the page takes.
 */
const FACES = parties.PARTIES.map((party, at) => face(party, `tm-coin-${at}`))
/**
 * Where each part of the section stands in each state, for as many parties as
 * each side brings out.
 */
const STAGE = new stage.Stage(parties.COUNTS)

/**
 * The coin of the party at `at`, a partner's linking to its page and a
 * teammate's ready to turn over to the marks of their profiles on its back,
 * the one `backs` holds at `at`.
 */
function coin(at: number, backs: readonly string[]): VNode {
  const party = parties.PARTIES[at]!
  if ('href' in party) {
    return h('a', {
      'aria-label' : party.label,
      class        : 'tm-team-coin',
      href         : party.href,
      innerHTML    : FACES[at],
      ...OFFSITE
    })
  }
  return h('div', { class: 'tm-team-flip' }, [h('div', { class: 'tm-team-turn' }, [
    h('div', { class: 'tm-team-front', innerHTML: FACES[at] }),
    h('div', { class: 'tm-team-back', innerHTML: backs[at] })
  ])])
}

/**
 * The coins on `side`, inert while they wait behind the badge, each teammate's
 * coin turning over to its back in `backs`.
 */
function coins(backs: readonly string[], calling: Calling, side: stage.Side): VNode {
  const open = calling.open.value
  return h('ul', {
    'aria-label' : `The ${side}`,
    class        : 'tm-team-members',
    inert        : open !== side
  }, STAGE.membersOf(side).map(at => h('li', {
    class : 'tm-team-member tm-team-piece',
    style : STAGE.coin(at, open),
    ...calling.member(at)
  }, [legs(coin(at, backs))])))
}

/**
 * `inside` carried in the two nested legs a part holds, so a long move the part
 * and its legs make sets off in three equal steps a beat apart and eases out
 * rather than leaping.
 */
const legs = (inside: VNodeChild): VNode =>
  h('div', { class: 'tm-team-leg' }, [h('div', { class: 'tm-team-leg' }, [inside])])

/**
 * The column of names on `side` of the badge's plumb line, laid over the badge
 * as a button that brings out the side's coins, each name lighting its party.
 * The names stand joined as a sentence lists them, which the button's name
 * repeats after the side, so the name a reader hears carries the names the
 * column shows.
 */
function roster(calling: Calling, side: stage.Side): VNode {
  const members                 = STAGE.membersOf(side)
  const called                  = members.map(at => parties.PARTIES[at]!.called)
  const laid                    = column(called, side, STAGE.longest)
  const [left, top, wide, high] = laid.placed
  const names                   = laid.calls.map((call, at) => {
    const [x, y, width, height] = call.row
    return h('g', { class: 'tm-team-call', ...calling.call(members[at]!) }, [
      h('rect', { class: 'tm-team-row', height, width, x, y }),
      h('path', { class: 'tm-team-rule', d: call.rule, pathLength: 1 }),
      h('text', {
        'font-size'      : laid.size,
        'letter-spacing' : `${laid.spacing}em`,
        'text-anchor'    : laid.anchor,
        x                : call.x,
        y                : call.y
      }, call.name.toUpperCase())
    ])
  })

  return h('div', { class: 'tm-team-roster tm-team-piece', style: STAGE.badge(calling.open.value) }, [legs(
    h('button', {
      'aria-label' : `The ${side}: ${listed(called)}`,
      class        : 'tm-team-side',
      style        : { height: high, left, top, width: wide },
      type         : 'button',
      ...calling.opener(side)
    }, [h('svg', { 'aria-hidden': 'true', class: 'tm-team-column', viewBox: laid.box.join(' ') }, joined(names))])
  )])
}

/**
 * The team section, the badge at its middle naming every party in two columns
 * either side of a plumb line, each column bringing its side's coins out from
 * behind the badge, a held teammate's coin turning over to the marks of their
 * profiles, and the badge's rim reading out the party held. The section's own
 * words say the same, so the page keeps them hidden, where GitHub and the
 * site's search still read them. The authors come from the citation as
 * `docs:render` writes it, and the address and each mark's glyph from the
 * repository through the page's frontmatter.
 */
export const Team = defineComponent({
  name: 'Team',

  setup(_, { slots }) {
    const { frontmatter } = useData()
    const calling         = new Calling(STAGE)
    const front           = computed(() => frontmatter.value[FRONT_KEY] as Front)
    const stamped         = computed(() =>
      badge({ address: front.value.address, affiliation: parties.AFFILIATION, parties: parties.PARTIES }))
    const backs           = computed(() => parties.TEAMMATES.map((teammate, at) =>
      reverse(teammate, front.value.glyphs, `tm-coin-back-${at}`)))

    return (): VNode => h('div', { class: 'tm-team', style: STAGE.boxed, ...calling.rooted }, [
      ...stage.SIDES.flatMap(side => [roster(calling, side), coins(backs.value, calling, side)]),
      h('div', { class: 'tm-team-badge tm-team-piece', style: STAGE.badge(calling.open.value) }, [
        legs(h('div', { class: 'tm-team-face', innerHTML: stamped.value }))
      ]),
      h('div', { class: 'tm-team-words', hidden: true }, slots.default?.())
    ])
  }
})
