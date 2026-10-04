import { lerp }                                from 'culori/fn'
import { withBase }                            from 'vitepress'
import { type Ref, type VNode, h, ref, watch } from 'vue'

import * as miniature               from '../../../../lib/shared/front/plate/miniature.ts'
import { SHAPE, type SectionPlate } from '../../../../lib/shared/front/plate/schemas.ts'
import { clamp, fmt }               from '../../../../lib/shared/svg.ts'
import type { Handover }            from './handover.ts'
import { layerOf }                  from './plate.ts'

/**
 * What the locator calls the stretch of a page above its first heading but its
 * title, where a drawing in the page's opening stands.
 */
const OPENING = 'Its opening lines'
/**
 * The keys that step the locator from one heading of its page to the next.
 */
const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 }

/**
 * The locator beside the plate's drawing, a miniature of the page that holds
 * the drawing with the drawing's box lit and a band over the stretch of the
 * page it sits in, beside the page's title and the heading over that stretch.
 * The miniature reshapes from one page to the next as the water hands the plate
 * over, and its band moves with the water to the drawing's stretch. A reader
 * who points along it, or steps through it with the arrow keys, moves the band
 * to the stretch they reach and reads its heading, and following the locator
 * opens the page at that heading.
 *
 * Args:
 *   handover : The plate's handover, whose moment the miniature is drawn at.
 *   plates   : Each section's plate a reader has reached, under its section.
 *   at       : Which section the water rises to.
 */
export class Locator {
  readonly map     = ref<SVGSVGElement>()
  readonly pointed = ref<number>()

  readonly #handover : Handover
  readonly #maps     = new Map<number, miniature.Miniature>()
  readonly #plates   : ReadonlyMap<number, SectionPlate>

  #drawn = ''

  constructor(handover: Handover, plates: ReadonlyMap<number, SectionPlate>, at: Ref<number>) {
    this.#handover = handover
    this.#plates   = plates
    watch(at, () => { this.pointed.value = undefined })
    watch(() => plates.size, () => { this.draw(true) }, { flush: 'post' })
  }

  /**
   * Draws the miniature at the moment the handover stands at, each row the
   * share of the way from where it stands on the page the water leaves to where
   * it stands on the page the water reaches, and lays the band over the stretch
   * a reader points at, or else the drawing's, moving with the water while it
   * travels and gliding along the site's curve once it rests.
   *
   * Args:
   *   anew: Whether to draw the moment again although it was drawn last.
   */
  readonly draw = (anew = false): void => {
    const { from, share, to } = this.#handover
    const [one, other]        = [this.#mapOf(from), this.#mapOf(to)]
    const svg                 = this.map.value
    const moment              = `${from} ${to} ${share} ${this.pointed.value}`
    if (!svg || !other || (moment === this.#drawn && !anew)) return
    this.#drawn = moment
    const carried = share < 1 && one !== undefined
    const shown   = carried ? one.toward(other, share) : other
    for (const kind of miniature.ROW_KINDS) {
      const rows = shown.rowsOf(kind)
      svg.querySelectorAll(`.tm-locator-${kind}`).forEach((part, index) => {
        const row = rows[index]
        part.setAttribute('y', fmt(row?.y ?? SHAPE.height - SHAPE.margin))
        part.setAttribute('width', fmt(row?.w ?? 0))
        part.setAttribute('height', fmt(row?.h ?? 0))
      })
    }
    const goal  = other.span(this.pointed.value ?? other.lit.head)
    const band  = carried ? one.span(one.lit.head) : goal
    const at    = carried ? share : 1
    const moved = (key: 'h' | 'y'): string => fmt(lerp(band[key], goal[key], at))
    svg.classList.toggle('tm-locator-carried', carried)
    svg.querySelector<SVGRectElement>('.tm-locator-band')!.style.transform =
      `translate(0px, ${moved('y')}px) scale(1, ${moved('h')})`
  }

  /**
   * What the locator lays beside the drawing, meaning the miniature and the
   * words of every section a reader has reached, each a layer the plate's
   * handover trades, with what a reader points at set over the heading's line.
   */
  vnode(at: number): VNode {
    const map    = this.#mapOf(at)
    const plate  = this.#plates.get(at)
    const head   = this.pointed.value === undefined ? map?.held : map?.heads[this.pointed.value]
    const anchor = head?.anchor ? `#${head.anchor}` : ''
    return h('a', {
      class          : ['tm-locator', { 'tm-locator-pointing': this.pointed.value !== undefined }],
      href           : plate ? withBase(`${plate.held.page.link}${anchor}`) : undefined,
      onBlur         : () => { this.#point() },
      onKeydown      : (event: KeyboardEvent) => { this.#stepped(event) },
      onPointerleave : () => { this.#point() },
      onPointermove  : (event: PointerEvent) => { this.#pointedAt(event) }
    }, [
      h('svg', {
        'aria-hidden'       : 'true',
        class               : 'tm-locator-map',
        preserveAspectRatio : 'none',
        ref                 : this.map,
        viewBox             : `0 0 ${SHAPE.width} ${SHAPE.height}`
      }, [
        h('rect', {
          class  : 'tm-locator-paper',
          height : SHAPE.height - 1,
          rx     : 3,
          width  : SHAPE.width - 1,
          x      : 0.5,
          y      : 0.5
        }),
        h('rect', { class: 'tm-locator-band', height: 1, width: SHAPE.width - 3, x: 1.5, y: 0 }),
        ...miniature.ROW_KINDS.flatMap(kind => Array.from({ length: this.#most(kind) }, () =>
          h('rect', { class: `tm-locator-${kind}`, rx: 0.5, x: SHAPE.inset })))
      ]),
      h('div', { class: 'tm-locator-words' }, [
        h('div', { class: 'tm-reading-stack' }, [...this.#plates].map(([index, one]) =>
          layerOf(index, at, this.#whereOf(index, one)))),
        h('span', { class: 'tm-locator-pointed' }, this.pointed.value === undefined ? [] : [
          h('span', { class: 'tm-locator-heading', innerHTML: head?.text }),
          h('span', { class: 'tm-caps' }, 'Opens the page here')
        ])
      ])
    ])
  }

  #mapOf(index: number): miniature.Miniature | undefined {
    const plate = this.#plates.get(index)
    if (plate && !this.#maps.has(index)) this.#maps.set(index, miniature.Miniature.of(plate.held.blocks))
    return this.#maps.get(index)
  }

  /**
   * How many rows of `kind` the longest page any reached section holds runs to,
   * which is how many the miniature keeps.
   */
  #most(kind: miniature.RowKind): number {
    return Math.max(0, ...[...this.#plates.keys()].map(index => this.#mapOf(index)!.rowsOf(kind).length))
  }

  #point(head?: number): void {
    this.pointed.value = head
    this.draw()
  }

  #pointedAt(event: PointerEvent): void {
    const box = this.map.value!.getBoundingClientRect()
    this.#point(this.#mapOf(this.#handover.to)?.headAt((event.clientY - box.top) / box.height * SHAPE.height))
  }

  #stepped(event: KeyboardEvent): void {
    const step = STEPS[event.key]
    const map  = this.#mapOf(this.#handover.to)
    if (step === undefined || !map) return
    event.preventDefault()
    this.#point(clamp((this.pointed.value ?? map.lit.head) + step, 0, map.heads.length - 1))
  }

  /**
   * Where a section's drawing sits, as the page that holds it and the heading
   * over its stretch of that page.
   */
  #whereOf(index: number, plate: SectionPlate): VNode {
    const map = this.#mapOf(index)!
    return h('span', { class: 'tm-locator-where' }, [
      h('span', { class: 'tm-caps' }, `In ${plate.held.page.title}`),
      map.opening
        ? h('span', { class: 'tm-locator-heading' }, OPENING)
        : h('span', { class: 'tm-locator-heading', innerHTML: map.held.text })
    ])
  }
}
