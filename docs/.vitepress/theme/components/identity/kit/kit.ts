import { Reach, reaching }                                                                           from '@tidemark/kit/chrome'
import { Choice }                                                                                    from '@tidemark/kit/controls'
import { useCycleList, useElementBounding }                                                          from '@vueuse/core'
import { tv }                                                                                        from 'tailwind-variants/lite'
import { computed, defineComponent, h, mergeProps, onMounted, provide, reactive, shallowRef, watch } from 'vue'

import { PieceCard }                      from './card.ts'
import { ENTRIES, KEYS, PIECES, pieceOf } from './pieces.ts'
import { MARKING }                        from './parts.ts'
import { SCENED }                         from './scenes.ts'

/**
 * The walk's parts: a head naming where the walk stands beside Back and Next,
 * a rail of dots grouped under the kit's entries, and the stage the entry's
 * scene stands on, a guide bracketing the piece the walk stands on as the
 * Identity page's title brackets each length.
 */
const PARTS = tv({
  slots: {
    base   : 'mt-20 mb-0 grid gap-12',
    corner : 'absolute size-10 border-link',
    dots   : 'flex flex-wrap gap-6',
    group  : 'grid content-start gap-6',
    head   : 'flex flex-wrap items-center justify-between gap-x-12 gap-y-8',
    how    : 'm-0 text-15/1.55 text-quiet',
    name   : 'tm-caps',
    rail   : 'flex flex-wrap gap-x-20 gap-y-10',
    stage  : '@container relative rounded-8 bg-sunken p-20 @max-460:p-12',
    turns  : 'flex gap-6',

    dot: [
      'block size-10 cursor-pointer rounded-5 border-1.5 border-quiet hover:scale-125 hover:border-link',
      'data-focus-visible:focus-ring on:border-link on:bg-link',
      'motion-safe:transition motion-safe:duration-hover'
    ],
    guide: [
      'pointer-events-none absolute',
      'motion-safe:transition-all motion-safe:duration-settle'
    ]
  },
  variants: {
    here   : { false: { name: 'text-quiet' }, true: { name: 'text-ink' } },
    placed : { false: { guide: 'opacity-0' }, true: { guide: 'opacity-100' } }
  }
})()

/**
 * Where each of the guide's four corners stands and which two edges it draws.
 */
const CORNERS = [
  '-top-6 -left-6 border-t-2 border-l-2', '-top-6 -right-6 border-t-2 border-r-2',
  '-bottom-6 -left-6 border-b-2 border-l-2', '-right-6 -bottom-6 border-r-2 border-b-2'
] as const

const HOW = 'Back and Next walk the whole kit one piece at a time, and the scene above the card changes as '
          + 'the walk crosses into each part of it. Point at a dot or a piece to read it, and press it to walk there.'

/**
 * The piece of a scene an event lands in, read off the element it stands in.
 */
const keyOf = (event: Event): string | undefined => reaching(event.target, 'piece')?.dataset.piece

/**
 * The box of the piece `key` within `stage`, measured against the stage, for
 * the guide laid over the scene, or nothing until it has been measured once
 * the walk has mounted.
 */
function useSpotted(stage: () => HTMLElement | undefined, key: () => string) {
  const piece  = shallowRef<HTMLElement>()
  const framed = reactive(useElementBounding(stage))
  const marked = reactive(useElementBounding(piece))
  onMounted(() => {
    watch([key, stage], () => {
      requestAnimationFrame(() => {
        piece.value = stage()?.querySelector<HTMLElement>(`[data-piece="${key()}"]`) ?? undefined
        framed.update()
        marked.update()
      })
    }, { immediate: true })
  })
  return computed(() => piece.value && marked.width > 0
    ? { height: `${marked.height}px`, left: `${marked.left - framed.left}px`, top: `${marked.top - framed.top}px`, width: `${marked.width}px` }
    : undefined)
}

/**
 * The catalog of the kit: the whole kit as one run of dots grouped under its
 * entries, which Back and Next walk end to end, over the scene of the entry
 * the walk stands in, and beneath it the card reading out the piece the walk
 * stands on, or the one a reader points at without moving the walk. The
 * page's includes of each file the pieces are written in stand in the card's
 * well, which shows the shown piece's on request.
 */
export const KitCatalog = defineComponent({
  name: 'KitCatalog',

  setup(_props, { slots }) {
    const keys            = PIECES.map(piece => piece.key)
    const walk            = useCycleList(keys)
    const reach           = new Reach(walk.state)
    const dots            = new Choice(reach.picked, keys)
    const stage           = shallowRef<HTMLElement>()
    const guided          = useSpotted(() => stage.value, () => reach.picked.value)
    const pick            = (event: Event): void => { reach.picked.value = keyOf(event) ?? reach.picked.value }
    provide(MARKING, key => key === reach.pointing.value && key !== reach.picked.value)
    return () => {
      const held = pieceOf(reach.picked.value)
      return h('figure', { class: PARTS.base() }, [
        h('p', { class: PARTS.how() }, HOW),
        h('div', { class: PARTS.head() }, [
          h('span', { class: 'tm-caps' }, `${walk.index.value + 1} of ${keys.length} · ${ENTRIES[held.entry].name}`),
          h('span', { class: PARTS.turns() }, [
            h('button', { class: 'tm-button', onClick: () => { walk.prev() }, type: 'button' }, [h('span', { 'aria-hidden': 'true' }, '← '), 'Back']),
            h('button', { class: 'tm-button', onClick: () => { walk.next() }, type: 'button' }, ['Next', h('span', { 'aria-hidden': 'true' }, ' →')])
          ])
        ]),
        h('div', { ...dots.group, 'aria-label': 'Every piece of the kit', 'class': PARTS.rail() }, KEYS.map(entry => h('div', { class: PARTS.group() }, [
          h('span', { 'aria-hidden': 'true', 'class': PARTS.name({ here: entry === held.entry }) }, ENTRIES[entry].name),
          h('span', { class: PARTS.dots() }, ENTRIES[entry].pieces.map(piece => h('label', mergeProps(dots.option(piece.key), {
            class          : PARTS.dot(),
            onPointerenter : () => { reach.hold(piece.key) },
            onPointerleave : reach.release,
            title          : piece.name
          }), [dots.radio(piece.key, { 'aria-label': piece.name })])))
        ]))),
        h('div', {
          class         : PARTS.stage(),
          onFocusin     : pick,
          onPointerdown : pick,
          onPointerleave: reach.release,
          onPointerover : (event: PointerEvent) => { const key = keyOf(event); if (key) reach.hold(key) },
          ref           : stage
        }, [
          h(SCENED[held.entry].scene, { key: held.entry }),
          h('div', { 'aria-hidden': 'true', 'class': PARTS.guide({ placed: guided.value !== undefined }), 'style': guided.value }, CORNERS.map(corner =>
            h('i', { class: [PARTS.corner(), corner] })))
        ]),
        h(PieceCard, { shown: reach.shown.value }, slots)
      ])
    }
  }
})
