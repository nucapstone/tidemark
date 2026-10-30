import { useEventListener }                     from '@vueuse/core'
import { type DefaultTheme, useData, withBase } from 'vitepress'
import { type ShallowRef, type VNode, Transition, defineComponent, h, onMounted, shallowRef, useTemplateRef, watch } from 'vue'

import { DURATIONS, SINE }                  from '../../../lib/shared/drawing/timing.ts'
import * as cabinet                         from '../../../lib/shared/sandbox/cabinet.ts'
import { type Replayed, dataFound }         from '../../../lib/shared/sandbox/replay.ts'
import type { Provenance, Visual }          from '../../../lib/shared/sandbox/schemas.ts'
import { Stack }                            from '../../controls/stack.ts'
import { Placed, mark, pictureOf }          from './pieces.ts'
import { type Reading, readingOf, readout } from './readout.ts'

/**
 * What the cabinet holds as a reader moves through it: the visual on the
 * glass, the drawer drawn out, and what the last replay found, beside what
 * lifts a visual onto the glass.
 */
interface Held {
  lift    : (visual: Visual, from?: HTMLElement) => void
  lifted  : ShallowRef<Visual>
  open    : ShallowRef<string | null>
  reading : () => Reading
}

/**
 * Draws the pictures of what a drawer holds into its tray, each scaled from
 * the column's width to its place in the tray, all read at once, wherever a
 * picture has not been drawn yet.
 */
async function fill(box: HTMLElement, drawer: cabinet.Drawer): Promise<void> {
  await Promise.all(drawer.visuals.map(async visual => {
    const holder = box.querySelector<HTMLElement>(`[data-picture="${visual.key}"]`)
    if (!holder || holder.childElementCount > 0) return
    const picture = await pictureOf(visual)
    if (!picture) return
    holder.append(picture)
    holder.style.setProperty('--tm-picture-zoom', String(holder.clientWidth / box.clientWidth))
  }))
}

/**
 * Raises a copy of the picture `from` holds out of the tray onto the stage,
 * along the sine, fading as it reaches the glass, unless a reader prefers
 * reduced motion.
 */
function rise(from: HTMLElement, stage: HTMLElement, box: HTMLElement): void {
  const picture = from.querySelector<HTMLElement>('.tm-cabinet-picture')
  if (!picture || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const [start, end, origin] = [picture, stage, box].map(each => each.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect]
  const ghost                = Object.assign(picture.cloneNode(true) as HTMLElement, { className: 'tm-cabinet-ghost' })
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
 * One visual in its drawer's tray, its picture over its name beside what the
 * last replay found for its data, the place it leaves marked while it stands
 * on the glass.
 */
const piece = (held: Held) => (visual: Visual, at: number): VNode => h('button', {
  'aria-pressed' : String(held.lifted.value === visual),
  'class'        : ['tm-cabinet-piece', { 'tm-cabinet-lifted': held.lifted.value === visual }],
  'style'        : { '--tm-at': at },
  'type'         : 'button',
  'onClick'      : (event: MouseEvent) => { held.lift(visual, event.currentTarget as HTMLElement) }
}, [
  h('span', { 'class': 'tm-cabinet-picture', 'data-picture': visual.key }),
  h('span', { class: 'tm-cabinet-tag' }, [
    mark(dataFound(visual, held.reading().replayed)),
    h('span', cabinet.nameOf(visual, held.reading().titles))
  ]),
  h('span', { 'aria-hidden': 'true', 'class': 'tm-caps tm-cabinet-away' }, 'On the glass')
])

/**
 * One drawer, its front labeled with its part of the site and how many it
 * holds beside its pull, over the tray it draws out to.
 */
function drawerOf(held: Held, drawer: cabinet.Drawer): VNode {
  const out = held.open.value === drawer.key
  return h('section', { class: ['tm-cabinet-drawer', { 'tm-cabinet-out': out }] }, [
    h('button', {
      'aria-controls' : `tm-cabinet-${drawer.key}`,
      'aria-expanded' : String(out),
      'class'         : 'tm-cabinet-front',
      'type'          : 'button',
      'onClick'       : () => { held.open.value = out ? null : drawer.key }
    }, [
      h('span', { class: 'tm-cabinet-label' }, [h('span', { class: 'tm-caps' }, drawer.name)]),
      h('span', { class: 'tm-cabinet-count' }, `${drawer.visuals.length} ${drawer.visuals.length === 1 ? 'visual' : 'visuals'}`),
      h('span', { 'aria-hidden': 'true', 'class': 'tm-cabinet-pull' })
    ]),
    h('div', { class: 'tm-cabinet-tray', id: `tm-cabinet-${drawer.key}`, inert: !out }, [
      h('div', { class: 'tm-cabinet-inner' }, drawer.visuals.map(piece(held)))
    ])
  ])
}

/**
 * The glass: what it names of each visual, every visual's readout laid in one
 * cell so the glass keeps the height of the tallest, over the visual on the
 * glass drawn live, the stage holding its height as one visual fades out and
 * the next fades in.
 */
const glass = (held: Held, stage: () => HTMLElement | null): VNode => h('div', { class: 'tm-cabinet-glass' }, [
  h('div', { 'aria-live': 'polite', 'class': 'tm-cabinet-read' }, [
    h(Stack, { shown: held.lifted.value.key }, () => held.reading().visuals.map(visual =>
      h('div', { key: visual.key }, readout(visual, held.reading()))))
  ]),
  h('div', { class: 'tm-cabinet-stage', ref: 'stage' }, [
    h(Transition, {
      mode          : 'out-in',
      name          : 'tm-cabinet-swap',
      onAfterEnter  : () => { stage()?.style.removeProperty('min-height') },
      onBeforeLeave : (leaving: Element) => { stage()?.style.setProperty('min-height', `${(leaving as HTMLElement).offsetHeight}px`) }
    }, () => h('div', { key: held.lifted.value.key }, [h(Placed, { visual: held.lifted.value })]))
  ])
])

/**
 * The sandbox's cabinet: the glass on top, where one visual that reads data
 * stands live beside what it reads, where it stands, and what the last replay
 * found for it, and beneath it a drawer for each part of the site holding such
 * a visual, its front labeled with the part's name and how many it holds.
 * Pressing a front draws its drawer out, the visuals inside arriving one after
 * another, each the picture its page renders over its name, and pressing one
 * lifts it onto the glass, its picture rising from the tray before the visual
 * draws there, its place in the tray left marked. One drawer stands open at a
 * time, Escape slides it shut, and the address becomes the visual's own, the
 * page the sandbox builds for it, which opens the cabinet with it lifted.
 */
export const Cabinet = defineComponent({
  setup() {
    const { params, theme } = useData<DefaultTheme.Config & { provenance: Provenance }>()
    const replayed          = shallowRef<Replayed | null>(null)
    const reading           = (): Reading => readingOf(theme.value, replayed.value)
    const drawers           = cabinet.drawersOf(reading().visuals)
    const holding           = (visual: Visual): string => drawers.find(each => each.visuals.includes(visual))!.key
    const named             = reading().visuals.find(visual => visual.key === params.value?.[cabinet.LIFTED])
    const first             = named ?? reading().visuals[0]!
    const box               = useTemplateRef<HTMLElement>('box')
    const stage             = useTemplateRef<HTMLElement>('stage')
    const held: Held        = {
      lift: (visual, from) => {
        if (from && stage.value && box.value) rise(from, stage.value, box.value)
        held.lifted.value = visual
        held.open.value   = holding(visual)
        history.replaceState(history.state, '', withBase(cabinet.liftedAt(visual)))
      },
      lifted  : shallowRef(first),
      open    : shallowRef(holding(first)),
      reading : reading
    }

    watch(held.open, key => {
      const drawer = drawers.find(each => each.key === key)
      if (drawer && box.value) void fill(box.value, drawer)
    })
    onMounted(async () => {
      void fill(box.value!, drawers.find(drawer => drawer.key === held.open.value)!)
      const reply    = await fetch(withBase('/replay.json')).catch(() => null)
      replayed.value = reply?.ok ? await reply.json() as Replayed : null
    })
    useEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') held.open.value = null
    })

    return () => h('div', { class: 'tm-cabinet', ref: 'box' }, [
      glass(held, () => stage.value),
      h('div', { class: 'tm-cabinet-drawers' }, drawers.map(drawer => drawerOf(held, drawer)))
    ])
  }
})
