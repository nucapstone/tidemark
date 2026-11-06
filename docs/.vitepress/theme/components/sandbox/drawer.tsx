import { DURATIONS, SINE }        from '@tidemark/kit/drawing'
import { tv }                     from 'tailwind-variants/lite'
import { withBase }               from 'vitepress'
import type { ShallowRef, VNode } from 'vue'

import { PREVIEW, RENDITIONS } from '../../../lib/shared/preview/schemas.ts'
import * as cabinet            from '../../../lib/shared/sandbox/cabinet.ts'
import { dataFound }           from '../../../lib/shared/sandbox/replay.ts'
import type { Stamped }        from '../../../lib/shared/sandbox/schemas.ts'
import { mark }                from './pieces.tsx'
import type { Reading }        from './readout.tsx'

/**
 * A drawer's parts: a raised front under a hairline with its name on a label
 * holder framed in the muted ink, its count in the mono face, and a pull at its
 * end, which sinks as the drawer draws out to its tray, the visuals inside
 * arriving one after another, each a picture of the visual over its name, the
 * one on the glass leaving its place marked. A picture is the tray copy of the
 * preview card the page the sandbox builds for the visual names, at the
 * card's own width to height across the tray's column, without the margin the
 * page's prose gives an image. The fronts share the cabinet's grid, so every
 * label holder stands in one first column and every count in the column
 * beside it.
 */
const PARTS = tv({
  slots: {
    away: [
      'absolute top-14 left-1/2 -translate-x-1/2 caps text-quiet',
      'motion-safe:transition-opacity motion-safe:duration-arrive motion-safe:ease-sine'
    ],
    card   : 'm-0',
    count  : 'font-numerals text-13 font-500 whitespace-nowrap text-quiet tabular-nums',
    drawer : 'col-span-full grid grid-cols-subgrid overflow-hidden rounded-6 border border-rule bg-raised',
    front  : [
      'group/front col-span-full m-0 grid cursor-pointer grid-cols-subgrid items-center px-14 py-10 text-left text-ink',
      'focus-visible:rounded-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-link'
    ],
    ghost : 'pointer-events-none absolute z-8 wide-children origin-top-left overflow-hidden rounded-4',
    label : 'inline-flex items-center rounded-3 border border-muted-shown bg-page px-10 py-6 leading-1.25',
    piece : [
      'relative m-0 grid cursor-pointer content-start gap-8 rounded-4 border border-rule bg-page p-6 text-left text-ink',
      'hover:border-muted-shown focus-visible:focus-ring motion-safe:drawer-piece'
    ],
    picture: [
      'wide-children block overflow-hidden rounded-2',
      'motion-safe:transition-opacity motion-safe:duration-arrive motion-safe:ease-sine'
    ],
    pull: [
      'h-12 w-40 justify-self-end rounded-b-10 border-1.5 border-t-0 border-muted-shown',
      'group-hover/front:border-ink motion-safe:drawer-pull'
    ],
    room: [
      'col-span-full grid min-h-0 grid-cols-tray gap-12 overflow-hidden border-t border-rule bg-sunken px-14',
      'motion-safe:drawer-room'
    ],
    tag  : 'flex items-start gap-6 text-14 leading-1.25 *:first:mt-1',
    tray : 'col-span-full grid motion-safe:drawer-tray'
  },

  variants: {
    lifted: {
      false : { away: 'opacity-0', picture: 'bg-raised' },
      true  : { away: 'opacity-100', picture: 'outline-1.5 -outline-offset-1.5 outline-muted-shown outline-dashed *:opacity-0' }
    },
    out: {
      false : { piece: 'translate-y-6 opacity-0', tray: 'grid-rows-shut' },
      true  : { piece: 'translate-y-0 opacity-100', pull: 'translate-y-3 border-ink', room: 'py-14', tray: 'grid-rows-struck' }
    }
  }
})

/**
 * What the cabinet holds as a reader moves through it: the visual on the
 * glass, the drawer drawn out, each drawer drawn out at least once, whose
 * pictures its tray then holds, and what the last replay found, beside what
 * lifts a visual onto the glass.
 */
export interface Held {
  lift    : (visual: Stamped, from?: HTMLElement) => void
  lifted  : ShallowRef<Stamped>
  open    : ShallowRef<string | null>
  opened  : ReadonlySet<string>
  reading : () => Reading
}

/**
 * Raises a copy of the picture `from` holds out of the tray onto the stage,
 * along the sine, fading as it reaches the glass, unless a reader prefers
 * reduced motion.
 */
export function rise(from: HTMLElement, stage: HTMLElement, box: HTMLElement): void {
  const picture = from.querySelector<HTMLElement>('[data-picture]')
  if (!picture || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const [start, end, origin] = [picture, stage, box].map(each => each.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect]
  const ghost                = Object.assign(picture.cloneNode(true) as HTMLElement, { className: PARTS().ghost() })
  Object.assign(ghost.style, {
    height : `${start.height}px`,
    left   : `${start.left - origin.left}px`,
    top    : `${start.top - origin.top}px`,
    width  : `${start.width}px`
  })
  box.append(ghost)
  ghost.animate([
    { opacity: 1, transform: 'none' },
    { offset: 0.7, opacity: 0.9 },
    { opacity: 0, transform: `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${end.width / start.width})` }
  ], { duration: DURATIONS.turn, easing: SINE, fill: 'forwards' }).addEventListener('finish', () => { ghost.remove() })
  stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

/**
 * The picture of a visual a drawer holds, the tray copy of its card as the
 * site serves it, at the card's own width to height, described as the card
 * describes itself.
 */
function pictured(visual: Stamped, name: string): VNode {
  const described = cabinet.describedAs(name, cabinet.partNameOf(visual), visual)
  return <img alt={described} class={PARTS().card()} decoding='async' height={PREVIEW.height} src={withBase(`/${cabinet.cardOn(visual, RENDITIONS.tray)}`)} width={PREVIEW.width} />
}

/**
 * One visual in its drawer's tray, its picture over its name beside what the
 * last replay found for its data, the place it leaves marked while it stands
 * on the glass, its picture loaded only once its drawer has drawn out.
 */
const piece = (held: Held, out: boolean, shown: boolean) => (visual: Stamped, at: number): VNode => {
  const lifted                = held.lifted.value === visual
  const { replayed, titles }  = held.reading()
  const name                  = cabinet.nameOf(visual, titles)
  const parts                 = PARTS({ lifted, out })
  return (
    <button
      aria-pressed={lifted}
      class={parts.piece()}
      onClick={(event: MouseEvent) => { held.lift(visual, event.currentTarget as HTMLElement) }}
      style={{ '--tm-at': at }}
      type='button'
    >
      <span class={parts.picture()} data-picture={visual.key}>{shown && pictured(visual, name)}</span>
      <span class={parts.tag()}>
        {mark(dataFound(visual, replayed))}
        <span>{name}</span>
      </span>
      <span aria-hidden='true' class={parts.away()}>On the glass</span>
    </button>
  )
}

/**
 * One drawer, its front labeled with its part of the site and how many it
 * holds beside its pull, over the tray it draws out to.
 */
export function drawerOf(held: Held, drawer: cabinet.Drawer): VNode {
  const out   = held.open.value === drawer.key
  const parts = PARTS({ out })
  return (
    <section class={parts.drawer()} data-out={out ? '' : undefined}>
      <button
        aria-controls={`tm-cabinet-${drawer.key}`}
        aria-expanded={out}
        class={parts.front()}
        onClick={() => { held.open.value = out ? null : drawer.key }}
        type='button'
      >
        <span class={parts.label()}><span class='caps'>{drawer.name}</span></span>
        <span class={parts.count()}>{`${drawer.visuals.length} ${drawer.visuals.length === 1 ? 'visual' : 'visuals'}`}</span>
        <span aria-hidden='true' class={parts.pull()} />
      </button>
      <div class={parts.tray()} id={`tm-cabinet-${drawer.key}`} inert={!out}>
        <div class={parts.room()}>{drawer.visuals.map(piece(held, out, held.opened.has(drawer.key)))}</div>
      </div>
    </section>
  )
}
