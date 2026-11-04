import { tv }                                             from 'tailwind-variants/lite'
import { type CSSProperties, type VNode, type VNodeChild } from 'vue'

import type { Calling }                 from './calling.ts'
import * as parties                     from './parties.ts'
import { joined, listed }               from '../../../../lib/shared/common/listed.ts'
import { column }                       from '../../../../lib/shared/front/team/badge.ts'
import { face }                         from '../../../../lib/shared/front/team/disk.ts'
import { legged, transition, turning } from '../../../../lib/shared/front/team/moves.ts'
import * as stage                       from '../../../../lib/shared/front/team/stage.ts'
import { OFFSITE }                      from '../../../../lib/shared/site/constants.ts'

/**
 * Each party's coin face up, under a name no other coin on the page takes.
 */
const FACES = parties.PARTIES.map((party, at) => face(party, `tm-coin-${at}`))
/**
 * How far a part and each leg carrying it move from where the part rests, in a
 * laptop's wide column and a phone's narrow one.
 */
const MOVED = 'translate-x-wide-x translate-y-wide-y max-60:translate-x-narrow-x max-60:translate-y-narrow-y'
/**
 * Where a part rests in a laptop's wide column and a phone's narrow one, which
 * a coin's own height leaves out.
 */
const RESTS = 'top-wide-top left-wide-left w-wide max-60:top-narrow-top max-60:left-narrow-left max-60:w-narrow'
/**
 * The parts of the section, which draws at one size and scales with its
 * column. Each part rests where the stage places it and moves to the state the
 * section stands at in its own size, carried in two nested legs, so nothing
 * reflows and only the parts meant to move ever move. A phone takes its own
 * places, the box growing no wider than the widest it is drawn for. A part
 * takes the pointer only where it is drawn, the box of the part and of each
 * leg holding it lagging behind it as it moves. A held teammate's coin lifts
 * and turns over to its back, and each column of the badge's names is a
 * button laid over the badge, whose names turn the link's hue under the
 * pointer and stand back while the other side is out.
 */
export const PARTS = tv({
  slots: {
    back    : 'absolute inset-0 wide-children block rotate-y-180 backface-hidden',
    badge   : 'z-4',
    coin    : 'relative wide-children block outline-none',
    column  : 'block size-full overflow-visible',
    face    : 'relative wide-children block',
    flip    : 'relative transform-3d',
    front   : 'relative wide-children block backface-hidden',
    inner   : ['relative block w-full scale-wide *:pointer-events-auto max-60:scale-narrow', MOVED],
    leg     : ['relative block w-full', MOVED],
    member  : 'group/member z-1 m-0 data-held:z-3 data-lit:z-3',
    members : 'm-0 contents list-none p-0',
    name    : 'fill-ink font-numerals font-500 group-hover/call:fill-deep group-hover/side:fill-deep group-data-lit/call:fill-deep',
    piece   : ['pointer-events-none absolute', RESTS, MOVED],
    roster  : 'z-5',
    row     : 'pointer-events-auto fill-transparent',
    team    : 'relative mx-auto mt-24 block aspect-wide w-full max-w-wide max-60:aspect-narrow max-60:max-w-narrow',
    turn    : 'relative transform-3d',

    side: [
      'group/side absolute m-0 cursor-pointer rounded-4 border-0 p-0 aria-expanded:cursor-default',
      'focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-link'
    ]
  },

  variants: {
    coin   : { false: { inner: 'h-full', leg: 'h-full', piece: 'h-wide max-60:h-narrow' }, true: { inner: 'h-auto', leg: 'h-auto', piece: 'h-auto' } },
    dimmed : { true: { name: 'opacity-62' } }
  },

  defaultVariants: { coin: false }
})()
/**
 * How a name in a column of the badge eases into the link's hue and back.
 */
const NAMED = transition(['fill', 'hover'], ['opacity', 'settle'])
/**
 * Where each part of the section stands in each state, for as many parties as
 * each side brings out.
 */
export const STAGE = new stage.Stage(parties.COUNTS)

/**
 * The coin of the party at `at`, a partner's linking to its page and a
 * teammate's ready to turn over to the marks of their profiles on its back,
 * the one `backs` holds at `at`.
 */
function coin(at: number, backs: readonly string[], calling: Calling): VNode {
  const party = parties.PARTIES[at]!
  if ('href' in party) {
    return <a aria-label={party.label} class={PARTS.coin()} href={party.href} innerHTML={FACES[at]} {...OFFSITE} />
  }
  const [flipped, turned] = turning(calling.held.value === at, calling.carried.value)
  return (
    <div class={PARTS.flip()} style={flipped}>
      <div class={PARTS.turn()} style={turned}>
        <div class={PARTS.front()} innerHTML={FACES[at]} />
        <div class={PARTS.back()} innerHTML={backs[at]} />
      </div>
    </div>
  )
}

/**
 * The coins on `side`, inert while they wait behind the badge, each teammate's
 * coin turning over to its back in `backs`.
 */
function coins(backs: readonly string[], calling: Calling, side: stage.Side): VNode {
  const { carried, from, open } = calling
  return (
    <ul aria-label={`The ${side}`} class={PARTS.members()} inert={open.value !== side}>
      {STAGE.membersOf(side).map(at => {
        const [piece, ...moves] = legged(STAGE.waits(at, open.value, from.value), carried.value)
        return (
          <li
            class={[PARTS.piece({ coin: true }), PARTS.member()]}
            style={{ ...STAGE.coin(at, open.value), transition: piece }}
            {...calling.member(at)}
          >
            {legs(coin(at, backs, calling), moves, true)}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * `inside` carried in the two nested legs a part holds, each moving by the
 * transition `moves` holds for it, so a long move the part and its legs make
 * sets off in three equal steps a beat apart and eases out rather than
 * leaping. The legs holding a `struck` coin stand as high as the coin itself.
 */
const legs = (inside: VNodeChild, [outer, inner]: readonly string[], struck = false): VNode => (
  <div class={PARTS.leg({ coin: struck })} style={{ transition: outer }}>
    <div class={PARTS.inner({ coin: struck })} style={{ transition: inner }}>{inside}</div>
  </div>
)

/**
 * The style the badge or a column over it stands in while the section stands
 * where `calling` sets it, beside the transitions its legs move by.
 */
function placed(calling: Calling): readonly [CSSProperties, readonly string[]] {
  const { carried, open } = calling
  const [piece, ...moves] = legged({}, carried.value)
  return [{ ...STAGE.badge(open.value), transition: piece }, moves]
}

/**
 * The column of names on `side` of the badge's plumb line, laid over the badge
 * as a button that brings out the side's coins, each name lighting its party.
 * The names stand joined as a sentence lists them, which the button's name
 * repeats after the side, so the name a reader hears carries the names the
 * column shows. While the other side is out, the names stand back.
 */
function roster(calling: Calling, side: stage.Side): VNode {
  const members                 = STAGE.membersOf(side)
  const called                  = members.map(at => parties.PARTIES[at]!.called)
  const laid                    = column(called, side, STAGE.longest)
  const [left, top, wide, high] = laid.placed
  const open                    = calling.open.value
  const name                    = PARTS.name({ dimmed: open !== 'rest' && open !== side })
  const [style, moves]          = placed(calling)
  const names                   = laid.calls.map((call, at) => {
    const [x, y, width, height] = call.row
    return (
      <g class='group/call' {...calling.call(members[at]!)}>
        <rect class={PARTS.row()} height={height} width={width} x={x} y={y} />
        <path {...call.rule} />
        <text
          class={name}
          font-size={laid.size}
          letter-spacing={`${laid.spacing}em`}
          style={{ transition: NAMED }}
          text-anchor={laid.anchor}
          x={call.x}
          y={call.y}
        >
          {call.name.toUpperCase()}
        </text>
      </g>
    )
  })

  return (
    <div class={[PARTS.piece(), PARTS.roster()]} style={style}>
      {legs(
        <button
          aria-label={`The ${side}: ${listed(called)}`}
          class={PARTS.side()}
          style={{ height: high, left, top, width: wide }}
          type='button'
          {...calling.opener(side)}
        >
          <svg aria-hidden='true' class={PARTS.column()} viewBox={laid.box.join(' ')}>{joined(names)}</svg>
        </button>,
        moves
      )}
    </div>
  )
}

/**
 * The badge at the section's middle, struck as `stamped`, standing where
 * `calling` sets the section.
 */
export function badged(calling: Calling, stamped: string): VNode {
  const [style, moved] = placed(calling)
  return (
    <div class={[PARTS.piece(), PARTS.badge()]} style={style}>
      {legs(<div class={PARTS.face()} innerHTML={stamped} />, moved)}
    </div>
  )
}

/**
 * Each side's column of names over the badge ahead of the coins it brings out,
 * each teammate's coin turning over to its back in `backs`.
 */
export const sides = (backs: readonly string[], calling: Calling): VNode[] =>
  stage.SIDES.flatMap(side => [roster(calling, side), coins(backs, calling, side)])
